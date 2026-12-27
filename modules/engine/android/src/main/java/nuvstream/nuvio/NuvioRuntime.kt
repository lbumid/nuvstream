package nuvstream.nuvio

import com.dokar.quickjs.binding.asyncFunction
import com.dokar.quickjs.binding.function
import com.dokar.quickjs.quickJs
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

class NuvioPluginException(message: String) : Exception(message)

/** Runs one Nuvio-format plugin call in a fresh QuickJS context. Crypto and cheerio are added in Phase 2. */
class NuvioRuntime(
    private val http: OkHttpClient = OkHttpClient(),
    private val dispatcher: CoroutineDispatcher = Dispatchers.Default,
    private val timeoutMs: Long = 60_000,
) {
    /** Returns the plugin's raw JSON result. */
    suspend fun getStreams(
        code: String, tmdbId: String, mediaType: String, season: Int? = null, episode: Int? = null,
    ): String = withContext(dispatcher) {
        withTimeout(timeoutMs) {
            val result = CompletableDeferred<String>()
            quickJs(dispatcher) {
                asyncFunction("__sleep") { args -> delay((args[0] as Number).toLong().coerceIn(0, 60_000)); null }
                asyncFunction("__fetch") { args ->
                    fetch(args[0] as String, args[1] as String, args[2] as String, args[3] as String?)
                }
                function("__resolve") { args -> result.complete(args[0] as String); null }
                function("__reject") { args ->
                    result.completeExceptionally(NuvioPluginException(args[0].toString())); null
                }
                evaluate<Any?>(POLYFILL)
                evaluate<Any?>("var module={exports:{}};var exports=module.exports;(function(){\n$code\n})();")
                val args = listOf(JsonPrimitive(tmdbId), JsonPrimitive(mediaType)).joinToString(",") +
                    ",${season ?: "undefined"},${episode ?: "undefined"}"
                evaluate<Any?>(
                    """(async function(){try{
                      var f=module.exports.getStreams||globalThis.getStreams;
                      if(!f)throw new Error("getStreams is missing");
                      __resolve(JSON.stringify(await f($args)||[]));
                    }catch(e){__reject(String(e&&e.message||e));}})();""",
                )
                result.await()
            }
        }
    }

    private suspend fun fetch(url: String, method: String, headers: String, body: String?): String =
        runInterruptible(Dispatchers.IO) {
            val request = Request.Builder().url(url)
            Json.parseToJsonElement(headers).jsonObject.forEach { (k, v) -> request.header(k, v.jsonPrimitive.content) }
            val payload = body?.toRequestBody() ?: if (method in setOf("POST", "PUT", "PATCH")) "".toRequestBody() else null
            http.newCall(request.method(method, payload).build()).execute().use { response ->
                buildJsonObject {
                    put("status", response.code)
                    put("url", response.request.url.toString())
                    put("body", response.body.string())
                    put("headers", buildJsonObject { response.headers.forEach { (k, v) -> put(k.lowercase(), v) } })
                }.toString()
            }
        }

    private companion object {
        val POLYFILL = """
            globalThis.global = globalThis.window = globalThis.self = globalThis;
            (function(){
              var id = 0, live = {};
              globalThis.setTimeout = function(f, ms) {
                var i = ++id, a = Array.prototype.slice.call(arguments, 2); live[i] = 1;
                __sleep(Number(ms) || 0).then(function(){ if (live[i]) { delete live[i]; f.apply(null, a); } });
                return i;
              };
              globalThis.clearTimeout = function(i) { delete live[i]; };
            })();
            globalThis.fetch = async function(url, o) {
              o = o || {};
              var r = JSON.parse(await __fetch(String(url), (o.method || "GET").toUpperCase(),
                JSON.stringify(o.headers || {}), o.body == null ? null : String(o.body)));
              return { ok: r.status >= 200 && r.status < 300, status: r.status, url: r.url,
                headers: { get: function(n) { var v = r.headers[n.toLowerCase()]; return v === undefined ? null : v; } },
                text: async function() { return r.body; }, json: async function() { return JSON.parse(r.body); } };
            };
        """.trimIndent()
    }
}
