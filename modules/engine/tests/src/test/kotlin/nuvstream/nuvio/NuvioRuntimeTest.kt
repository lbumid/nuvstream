package nuvstream.nuvio

import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.io.File
import kotlin.time.Duration.Companion.seconds
import kotlin.time.measureTime

/** T0.2, T2.2, T2.4, T2.5, T2.7: Nuvio QuickJS runtime tests. */
class NuvioRuntimeTest {
    private val fixture = File(System.getProperty("fixtures"), "plugins/nuvio-good.js").readText()

    @Test
    fun `returns streams for an episode`() = withServer { server, base ->
        server.enqueue(MockResponse(body = """{"files":[{"path":"/a.mp4","quality":"1080p"},{"path":"/b.m3u8","quality":"720p"}]}"""))
        val json = NuvioRuntime(allowPrivateNetwork = true)
            .getStreams(fixture.replace("__BASE_URL__", base), "1396", "tv", 1, 2)
        assertEquals(
            """[{"name":"Fixture","title":"S1E2","url":"$base/a.mp4","quality":"1080p","headers":{"Referer":"https://example.test/"}},""" +
                """{"name":"Fixture","title":"S1E2","url":"$base/b.m3u8","quality":"720p","headers":{"Referer":"https://example.test/"}}]""",
            json,
        )
        val request = server.takeRequest()
        assertEquals("/tv/1396", request.url.encodedPath)
        assertEquals("yes", request.headers["X-Test"])
    }

    @Test
    fun `reports a plugin error`() = withServer { server, base ->
        server.enqueue(MockResponse(code = 503))
        val error = assertThrows<NuvioPluginException> {
            runBlocking {
                NuvioRuntime(allowPrivateNetwork = true)
                    .getStreams(fixture.replace("__BASE_URL__", base), "603", "movie")
            }
        }
        assertEquals("HTTP 503", error.message)
    }

    @Test
    fun `rejects non-array return value (T2_4)`() {
        val code = """module.exports.getStreams = async () => ({ url: "https://example.com/a.mp4" });"""
        val error = assertThrows<NuvioPluginException> {
            runBlocking { NuvioRuntime(allowPrivateNetwork = true).getStreams(code, "1", "movie") }
        }
        assertTrue(error.message?.contains("array") == true, "got: ${error.message}")
    }

    @Test
    fun `provides URL, base64, text codecs, crypto, console and settings (T2_2, T2_7)`() = withServer { server, base ->
        server.enqueue(MockResponse(body = """{"ok":true}"""))
        val code = """
            async function getStreams(tmdbId, mediaType, season, episode) {
              console.log("should not crash", tmdbId);
              const u = new URL("/api/resolve?token=abc", "$base");
              u.searchParams.set("id", tmdbId);
              const b64 = btoa("hello");
              const back = atob(b64);
              const bytes = new TextEncoder().encode("ok");
              const decoded = new TextDecoder().decode(bytes);
              const hash = nuvstreamCrypto.sha256("abc");
              const hmac = nuvstreamCrypto.hmacSha256("k", "msg");
              const apiKey = getSetting("apiKey", "missing");
              const res = await fetch(u.toString(), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ apiKey }),
              });
              const data = await res.json();
              return [{
                name: apiKey + ":" + back + ":" + decoded + ":" + hash.slice(0, 8) + ":" + hmac.slice(0, 8) + ":" + String(data.ok),
                url: u.toString(),
                quality: "1080p",
              }];
            }
            module.exports = { getStreams };
        """.trimIndent()
        val json = NuvioRuntime(allowPrivateNetwork = true).getStreams(
            code = code,
            tmdbId = "42",
            mediaType = "movie",
            settingsJson = """{"apiKey":"my-secret"}""",
        )
        assertTrue(json.contains("my-secret:hello:ok:ba7816bf:bf1a0c12:true"), "got: $json")
        val req = server.takeRequest()
        assertEquals("POST", req.method)
        assertEquals("/api/resolve", req.url.encodedPath)
        assertEquals("42", req.url.queryParameter("id"))
        assertEquals("""{"apiKey":"my-secret"}""", req.body?.utf8())
    }

    @Test
    fun `times out when a promise never settles`() {
        val code = "module.exports.getStreams = () => new Promise(() => {});"
        val time = measureTime {
            assertThrows<TimeoutCancellationException> {
                runBlocking { NuvioRuntime(timeoutMs = 500, allowPrivateNetwork = true).getStreams(code, "1", "movie") }
            }
        }
        assertTrue(time < 5.seconds, "took $time")
    }

    private fun withServer(block: suspend (MockWebServer, String) -> Unit) = MockWebServer().use { server ->
        server.start()
        runBlocking { block(server, server.url("/").toString().removeSuffix("/")) }
    }
}
