package nuvstream.nuvio

import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.Dns
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.net.InetAddress
import java.util.concurrent.atomic.AtomicInteger

/** T2.8: SEC-3 SSRF protection tests (direct, redirect, DNS rebinding). */
class SsrfGuardTest {
    @Test
    fun `blocks private, loopback, link-local and IPv4-mapped IPv6 addresses`() {
        val blocked = listOf(
            "127.0.0.1",
            "10.0.0.1",
            "172.16.5.10",
            "192.168.1.1",
            "169.254.169.254",
            "100.64.0.1",
            "0.0.0.0",
            "::1",
            "::ffff:127.0.0.1",
            "fc00::1",
            "fe80::1",
        )
        for (ip in blocked) {
            assertTrue(SsrfGuard.isBlockedAddress(InetAddress.getByName(ip)), "expected blocked: $ip")
        }
        assertFalse(SsrfGuard.isBlockedAddress(InetAddress.getByName("93.184.216.34")))
        assertFalse(SsrfGuard.isBlockedAddress(InetAddress.getByName("1.1.1.1")))
    }

    @Test
    fun `blocks direct request to loopback in NuvioRuntime by default`() {
        MockWebServer().use { server ->
            server.start()
            val url = server.url("/secret").toString()
            val code = """
                module.exports.getStreams = async () => {
                  const res = await fetch("$url");
                  return [{ name: "x", url: "$url" }];
                };
            """.trimIndent()
            val err = assertThrows<NuvioPluginException> {
                runBlocking { NuvioRuntime().getStreams(code, "1", "movie") }
            }
            assertTrue(err.message?.contains("Blocked") == true, "got: ${err.message}")
            assertEquals(0, server.requestCount)
        }
    }

    @Test
    fun `blocks redirect to private address before connecting`() {
        MockWebServer().use { server ->
            server.start()
            server.enqueue(
                MockResponse(
                    code = 302,
                    headers = okhttp3.Headers.headersOf("Location", "http://169.254.169.254/latest/meta-data/"),
                ),
            )
            // Fake DNS that pretends "public.test" resolves to a public IP when checked by SsrfGuard
            // is impossible without mocking socket, so instead test safeRedirectInterceptor directly via OkHttp.
            val fakeDns = object : Dns {
                override fun lookup(hostname: String): List<InetAddress> = when (hostname) {
                    "public.test" -> listOf(InetAddress.getByName("93.184.216.34"))
                    else -> listOf(InetAddress.getByName(hostname))
                }
            }
            val client = OkHttpClient.Builder()
                .followRedirects(false)
                .addInterceptor(SsrfGuard.safeRedirectInterceptor(fakeDns))
                .addInterceptor {
                    okhttp3.Response.Builder()
                        .request(it.request())
                        .protocol(okhttp3.Protocol.HTTP_1_1)
                        .code(302)
                        .message("Found")
                        .header("Location", "http://127.0.0.1:${server.port}/secret")
                        .body("".toResponseBody(null))
                        .build()
                }
                .build()

            assertThrows<SsrfBlockedException> {
                client.newCall(Request.Builder().url("http://public.test/start").build()).execute()
            }
            assertEquals(0, server.requestCount)
        }
    }

    @Test
    fun `blocks DNS rebinding when hostname resolves to loopback on second lookup`() {
        val calls = AtomicInteger(0)
        val rebindingDns = object : Dns {
            override fun lookup(hostname: String): List<InetAddress> {
                return if (calls.getAndIncrement() == 0) {
                    listOf(InetAddress.getByName("93.184.216.34"))
                } else {
                    listOf(InetAddress.getByName("127.0.0.1"))
                }
            }
        }
        val safeDns = SsrfGuard.safeDns(rebindingDns)
        assertEquals(listOf(InetAddress.getByName("93.184.216.34")), safeDns.lookup("rebind.test"))
        assertThrows<SsrfBlockedException> {
            safeDns.lookup("rebind.test")
        }
    }
}
