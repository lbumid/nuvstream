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

/** T0.2, JVM half: the Android test must produce the same JSON. */
class NuvioRuntimeTest {
    private val fixture = File(System.getProperty("fixtures"), "plugins/nuvio-good.js").readText()

    @Test
    fun `returns streams for an episode`() = withServer { server, base ->
        server.enqueue(MockResponse(body = """{"files":[{"path":"/a.mp4","quality":"1080p"},{"path":"/b.m3u8","quality":"720p"}]}"""))
        val json = NuvioRuntime().getStreams(fixture.replace("__BASE_URL__", base), "1396", "tv", 1, 2)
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
            runBlocking { NuvioRuntime().getStreams(fixture.replace("__BASE_URL__", base), "603", "movie") }
        }
        assertEquals("HTTP 503", error.message)
    }

    @Test
    fun `times out when a promise never settles`() {
        val code = "module.exports.getStreams = () => new Promise(() => {});"
        val time = measureTime {
            assertThrows<TimeoutCancellationException> {
                runBlocking { NuvioRuntime(timeoutMs = 500).getStreams(code, "1", "movie") }
            }
        }
        assertTrue(time < 5.seconds, "took $time")
    }

    private fun withServer(block: suspend (MockWebServer, String) -> Unit) = MockWebServer().use { server ->
        server.start()
        runBlocking { block(server, server.url("/").toString().removeSuffix("/")) }
    }
}
