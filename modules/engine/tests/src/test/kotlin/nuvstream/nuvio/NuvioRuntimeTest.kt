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
    fun `provides cheerio and crypto-js through require and as globals`() {
        val json = run(
            """
            const cheerio = require("cheerio-without-node-native");
            const CryptoJS = require("crypto-js");
            module.exports.getStreams = async () => {
              const ${'$'} = cheerio.load('<ul><li class="a"><a href="/x">One &amp; two</a></li><li>Three</li></ul>');
              const key = CryptoJS.enc.Utf8.parse("0123456789abcdef");
              const cipher = CryptoJS.AES.encrypt("secret", key, { iv: key }).toString();
              const salted = CryptoJS.AES.encrypt("p\u00e9", "password").toString();
              return [
                ${'$'}("li.a a").text(), ${'$'}("a").attr("href"), ${'$'}("li").map((i, e) => ${'$'}(e).text()).get().length,
                cipher, CryptoJS.AES.decrypt(cipher, key, { iv: key }).toString(CryptoJS.enc.Utf8),
                CryptoJS.AES.decrypt(salted, "password").toString(CryptoJS.enc.Utf8),
                CryptoJS.MD5("abc").toString(), globalThis.CryptoJS === CryptoJS,
              ];
            };
            """,
        )
        assertEquals(
            """["One & two","/x",2,"MI7tW+ZiM630s7engBaaTg==","secret","pé","900150983cd24fb0d6963f7d28e17f72",true]""",
            json,
        )
    }

    @Test
    fun `provides the other globals Nuvio plugins use`() {
        val json = run(
            """
            module.exports.getStreams = async () => {
              const enc = new TextEncoder();
              const raw = enc.encode("0123456789abcdef");
              const key = await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
              const algorithm = { name: "AES-GCM", iv: raw.slice(0, 12) };
              const sealed = await crypto.subtle.encrypt(algorithm, key, enc.encode("h\u00e9llo"));
              const opened = new TextDecoder().decode(await crypto.subtle.decrypt(algorithm, key, sealed));
              const pass = await crypto.subtle.importKey("raw", enc.encode("password"), "PBKDF2", false, ["deriveBits"]);
              const bits = await crypto.subtle.deriveBits(
                { name: "PBKDF2", hash: "SHA-1", salt: enc.encode("salt"), iterations: 2 }, pass, 160);
              const hex = Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, "0")).join("");
              const ticks = await new Promise((done) => {
                let n = 0;
                const id = setInterval(() => { if (++n === 3) { clearInterval(id); done(n); } }, 1);
              });
              const controller = new AbortController();
              const pending = fetch("https://example.com", { signal: controller.signal });
              controller.abort();
              const url = new URL("../b/?q=a%2Fb", "https://x.test/a/c/d");
              let missing;
              try { require("ws"); } catch (e) { missing = e.message; }
              return [
                opened, sealed.byteLength, hex, ticks, await pending.catch((e) => e.name), url.href,
                url.searchParams.get("q"), new Headers({ "X-A": "1" }).get("x-a"),
                TMDB_API_KEY, SCRAPER_ID, SCRAPER_SETTINGS.quality, missing,
              ];
            };
            """,
        )
        assertEquals(
            // Hex value checked against Node: pbkdf2Sync("password", "salt", 2, 20, "sha1").
            """["héllo",22,"ea6c014dc72d6f8ccd1ed92ace1d41f0d8de8957",3,"AbortError",""" +
                """"https://x.test/a/b/?q=a%2Fb","a/b","1","tmdb","scraper","1080p","Module 'ws' is not available"]""",
            json,
        )
    }

    @Test
    fun `sends and receives binary bodies and can stop at a redirect`() = withServer { server, base ->
        server.enqueue(MockResponse.Builder().body(okio.Buffer().write(byteArrayOf(0, -1, 10))).build())
        server.enqueue(MockResponse.Builder().code(302).addHeader("Location", "/next").build())
        val json = NuvioRuntime(allowPrivateNetwork = true).getStreams(
            """
            module.exports.getStreams = async () => {
              const r = await fetch("$base/bin", { method: "POST", body: new Uint8Array([0, 255, 7]) });
              const bytes = new Uint8Array(await r.arrayBuffer());
              const redirect = await fetch("$base/go", { redirect: "manual" });
              return [Array.from(bytes), redirect.status, redirect.headers.get("Location")];
            };
            """,
            "1", "movie",
        )
        assertEquals("""[[0,255,10],302,"/next"]""", json)
        assertEquals("00ff07", server.takeRequest().body?.hex())
    }

    @Test
    fun `test load accepts a plugin that requires a library and rejects one without getStreams`() = runBlocking {
        val runtime = NuvioRuntime(allowPrivateNetwork = true)
        assertTrue(runtime.testLoad("""const c = require("cheerio"); module.exports = { getStreams: async () => [] };"""))
        assertThrows<IllegalStateException> { runBlocking { runtime.testLoad("var x = 1;") } }
        Unit
    }

    private fun run(code: String): String = runBlocking {
        NuvioRuntime(allowPrivateNetwork = true).getStreams(
            code, "1", "movie",
            settingsJson = """{"quality":"1080p"}""", scraperId = "scraper", tmdbApiKey = "tmdb",
        )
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
