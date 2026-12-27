package nuvstream.nuvio

import com.dokar.quickjs.binding.asyncFunction
import com.dokar.quickjs.binding.function
import com.dokar.quickjs.quickJs
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.Dns
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.security.MessageDigest
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

class NuvioPluginException(message: String) : Exception(message)

/**
 * Runs one Nuvio-format plugin call in a fresh QuickJS context with SSRF-guarded fetch,
 * settings injection, timers, URL/URLSearchParams, base64, UTF-8 text codecs, and crypto hashes.
 * At most 10 plugin calls execute concurrently (SPEC section 6).
 */
class NuvioRuntime(
    http: OkHttpClient = OkHttpClient(),
    private val dispatcher: CoroutineDispatcher = Dispatchers.Default,
    private val timeoutMs: Long = 60_000,
    allowPrivateNetwork: Boolean = false,
    dns: Dns = Dns.SYSTEM,
) {
    private val client: OkHttpClient = if (allowPrivateNetwork) {
        http
    } else {
        SsrfGuard.newSafeHttpClient(http, dns)
    }

    /** Returns the plugin's raw JSON array result. */
    suspend fun getStreams(
        code: String,
        tmdbId: String,
        mediaType: String,
        season: Int? = null,
        episode: Int? = null,
        settingsJson: String = "{}",
    ): String = CONCURRENCY.withPermit {
        withContext(dispatcher) {
            withTimeout(timeoutMs) {
                val safeSettings = if (settingsJson.isBlank()) "{}" else settingsJson
                val result = CompletableDeferred<String>()
                quickJs(dispatcher) {
                    asyncFunction("__sleep") { args ->
                        delay((args[0] as Number).toLong().coerceIn(0, 60_000))
                        null
                    }
                    asyncFunction("__fetch") { args ->
                        fetch(
                            url = args[0] as String,
                            method = args[1] as String,
                            headers = args[2] as String,
                            body = args[3] as String?,
                        )
                    }
                    function("__digestHex") { args ->
                        val algo = args[0] as String
                        val input = args[1] as String
                        digestHex(algo, input)
                    }
                    function("__hmacHex") { args ->
                        val algo = args[0] as String
                        val key = args[1] as String
                        val input = args[2] as String
                        hmacHex(algo, key, input)
                    }
                    function("__resolve") { args ->
                        result.complete(args[0] as String)
                        null
                    }
                    function("__reject") { args ->
                        result.completeExceptionally(NuvioPluginException(args[0].toString()))
                        null
                    }
                    evaluate<Any?>(POLYFILL)
                    evaluate<Any?>(
                        "globalThis.__nuvioSettings = JSON.parse(${JsonPrimitive(safeSettings)});" +
                            "globalThis.settings = globalThis.__nuvioSettings;" +
                            "globalThis.getSetting = function(k, d){ return Object.prototype.hasOwnProperty.call(globalThis.__nuvioSettings, k) ? globalThis.__nuvioSettings[k] : d; };",
                    )
                    evaluate<Any?>("var module={exports:{}};var exports=module.exports;(function(){\n$code\n})();")
                    val args = listOf(JsonPrimitive(tmdbId), JsonPrimitive(mediaType)).joinToString(",") +
                        ",${season ?: "undefined"},${episode ?: "undefined"}"
                    evaluate<Any?>(
                        """(async function(){try{
                          var f=module.exports.getStreams||globalThis.getStreams;
                          if(typeof f!=="function")throw new Error("getStreams is missing");
                          var out=await f($args);
                          if(out==null){__resolve("[]");return;}
                          if(!Array.isArray(out))throw new Error("getStreams must return an array");
                          __resolve(JSON.stringify(out));
                        }catch(e){__reject(String(e&&e.message||e));}})();""",
                    )
                    val json = result.await()
                    val element = runCatching { Json.parseToJsonElement(json) }.getOrNull()
                    if (element !is JsonArray) {
                        throw NuvioPluginException("Plugin returned invalid JSON array")
                    }
                    json
                }
            }
        }
    }

    private suspend fun fetch(url: String, method: String, headers: String, body: String?): String =
        runInterruptible(Dispatchers.IO) {
            val request = Request.Builder().url(url)
            Json.parseToJsonElement(headers).jsonObject.forEach { (k, v) ->
                request.header(k, v.jsonPrimitive.content)
            }
            val payload = body?.toRequestBody()
                ?: if (method in setOf("POST", "PUT", "PATCH")) "".toRequestBody() else null
            client.newCall(request.method(method, payload).build()).execute().use { response ->
                buildJsonObject {
                    put("status", response.code)
                    put("statusText", response.message)
                    put("url", response.request.url.toString())
                    put("body", response.body.string())
                    put("headers", buildJsonObject {
                        response.headers.forEach { (k, v) -> put(k.lowercase(), v) }
                    })
                }.toString()
            }
        }

    private fun digestHex(algorithm: String, input: String): String {
        val jca = when (algorithm.uppercase()) {
            "SHA-256", "SHA256" -> "SHA-256"
            "SHA-1", "SHA1" -> "SHA-1"
            "SHA-512", "SHA512" -> "SHA-512"
            "MD5" -> "MD5"
            else -> throw IllegalArgumentException("Unsupported digest algorithm: $algorithm")
        }
        return MessageDigest.getInstance(jca)
            .digest(input.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
    }

    private fun hmacHex(algorithm: String, key: String, input: String): String {
        val jca = when (algorithm.uppercase()) {
            "SHA-256", "SHA256", "HMACSHA256" -> "HmacSHA256"
            "SHA-1", "SHA1", "HMACSHA1" -> "HmacSHA1"
            "SHA-512", "SHA512", "HMACSHA512" -> "HmacSHA512"
            else -> throw IllegalArgumentException("Unsupported HMAC algorithm: $algorithm")
        }
        val mac = Mac.getInstance(jca)
        mac.init(SecretKeySpec(key.toByteArray(Charsets.UTF_8), jca))
        return mac.doFinal(input.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
    }

    private companion object {
        val CONCURRENCY = Semaphore(10)

        val POLYFILL = """
            globalThis.global = globalThis.window = globalThis.self = globalThis;
            globalThis.console = {
              log: function(){},
              info: function(){},
              warn: function(){},
              error: function(){},
              debug: function(){}
            };
            (function(){
              var id = 0, live = {};
              globalThis.setTimeout = function(f, ms) {
                var i = ++id, a = Array.prototype.slice.call(arguments, 2); live[i] = 1;
                __sleep(Number(ms) || 0).then(function(){ if (live[i]) { delete live[i]; f.apply(null, a); } });
                return i;
              };
              globalThis.clearTimeout = function(i) { delete live[i]; };
            })();
            (function(){
              var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
              globalThis.btoa = function(input) {
                var str = String(input), out = "", i = 0;
                while (i < str.length) {
                  var c1 = str.charCodeAt(i++) & 0xFF;
                  var c2 = i < str.length ? str.charCodeAt(i++) : NaN;
                  var c3 = i < str.length ? str.charCodeAt(i++) : NaN;
                  var e1 = c1 >> 2;
                  var e2 = ((c1 & 3) << 4) | (isNaN(c2) ? 0 : ((c2 & 0xFF) >> 4));
                  var e3 = isNaN(c2) ? 64 : (((c2 & 15) << 2) | (isNaN(c3) ? 0 : ((c3 & 0xFF) >> 6)));
                  var e4 = isNaN(c3) ? 64 : (c3 & 63);
                  out += chars.charAt(e1) + chars.charAt(e2) + chars.charAt(e3) + chars.charAt(e4);
                }
                return out;
              };
              globalThis.atob = function(input) {
                var str = String(input).replace(/=+$/, "").replace(/\s+/g, "");
                var out = "", bc = 0, bs = 0, idx = 0, ch;
                while (idx < str.length) {
                  ch = chars.indexOf(str.charAt(idx++));
                  if (ch === -1) continue;
                  bs = bc % 4 ? bs * 64 + ch : ch;
                  if (bc++ % 4) out += String.fromCharCode(255 & (bs >> ((-2 * bc) & 6)));
                }
                return out;
              };
            })();
            globalThis.TextEncoder = function TextEncoder(){};
            globalThis.TextEncoder.prototype.encode = function(str) {
              var s = unescape(encodeURIComponent(String(str)));
              var arr = new Uint8Array(s.length);
              for (var i = 0; i < s.length; i++) arr[i] = s.charCodeAt(i);
              return arr;
            };
            globalThis.TextDecoder = function TextDecoder(){};
            globalThis.TextDecoder.prototype.decode = function(bytes) {
              var s = "";
              for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
              return decodeURIComponent(escape(s));
            };
            globalThis.URLSearchParams = function URLSearchParams(init) {
              this._entries = [];
              if (typeof init === "string") {
                var q = init.charAt(0) === "?" ? init.slice(1) : init;
                if (q) {
                  var parts = q.split("&");
                  for (var i = 0; i < parts.length; i++) {
                    var eq = parts[i].indexOf("=");
                    var k = eq >= 0 ? parts[i].slice(0, eq) : parts[i];
                    var v = eq >= 0 ? parts[i].slice(eq + 1) : "";
                    this._entries.push([decodeURIComponent(k.replace(/\+/g, " ")), decodeURIComponent(v.replace(/\+/g, " "))]);
                  }
                }
              } else if (init && typeof init === "object") {
                var keys = Object.keys(init);
                for (var j = 0; j < keys.length; j++) this._entries.push([keys[j], String(init[keys[j]])]);
              }
            };
            URLSearchParams.prototype.get = function(k) {
              for (var i = 0; i < this._entries.length; i++) if (this._entries[i][0] === k) return this._entries[i][1];
              return null;
            };
            URLSearchParams.prototype.set = function(k, v) {
              var found = false, next = [];
              for (var i = 0; i < this._entries.length; i++) {
                if (this._entries[i][0] === k) {
                  if (!found) { next.push([k, String(v)]); found = true; }
                } else next.push(this._entries[i]);
              }
              if (!found) next.push([k, String(v)]);
              this._entries = next;
            };
            URLSearchParams.prototype.append = function(k, v) { this._entries.push([String(k), String(v)]); };
            URLSearchParams.prototype.toString = function() {
              return this._entries.map(function(e){ return encodeURIComponent(e[0]) + "=" + encodeURIComponent(e[1]); }).join("&");
            };
            globalThis.URL = function URL(input, base) {
              var raw = String(input);
              if (base && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) {
                var b = new URL(String(base));
                if (raw.indexOf("//") === 0) raw = b.protocol + raw;
                else if (raw.charAt(0) === "/") raw = b.origin + raw;
                else raw = b.origin + b.pathname.replace(/\/[^/]*$/, "/") + raw;
              }
              var m = raw.match(/^([a-zA-Z][a-zA-Z0-9+.-]*:)\/\/([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/);
              if (!m) throw new TypeError("Invalid URL: " + raw);
              this.protocol = m[1].toLowerCase();
              this.host = m[2];
              var hp = this.host.match(/^([^:]+)(?::(\d+))?$/);
              this.hostname = hp ? hp[1] : this.host;
              this.port = hp && hp[2] ? hp[2] : "";
              this.origin = this.protocol + "//" + this.host;
              this.pathname = m[3] || "/";
              this.search = m[4] || "";
              this.hash = m[5] || "";
              this.searchParams = new URLSearchParams(this.search);
              this.href = this.origin + this.pathname + this.search + this.hash;
            };
            URL.prototype.toString = function() {
              var qs = this.searchParams.toString();
              return this.origin + this.pathname + (qs ? "?" + qs : "") + this.hash;
            };
            globalThis.nuvstreamCrypto = {
              sha256: function(s) { return __digestHex("SHA-256", String(s)); },
              sha1: function(s) { return __digestHex("SHA-1", String(s)); },
              md5: function(s) { return __digestHex("MD5", String(s)); },
              hmacSha256: function(key, s) { return __hmacHex("SHA-256", String(key), String(s)); }
            };
            globalThis.fetch = async function(url, o) {
              o = o || {};
              var hdrs = {};
              if (o.headers && typeof o.headers === "object") {
                var hk = Object.keys(o.headers);
                for (var i = 0; i < hk.length; i++) hdrs[hk[i]] = String(o.headers[hk[i]]);
              }
              var r = JSON.parse(await __fetch(String(url), (o.method || "GET").toUpperCase(),
                JSON.stringify(hdrs), o.body == null ? null : String(o.body)));
              var headersObj = {
                get: function(n) { var v = r.headers[String(n).toLowerCase()]; return v === undefined ? null : v; },
                has: function(n) { return r.headers[String(n).toLowerCase()] !== undefined; },
                forEach: function(cb) { Object.keys(r.headers).forEach(function(k){ cb(r.headers[k], k, headersObj); }); },
                entries: function() { return Object.keys(r.headers).map(function(k){ return [k, r.headers[k]]; }); }
              };
              return {
                ok: r.status >= 200 && r.status < 300,
                status: r.status,
                statusText: r.statusText || "",
                url: r.url,
                headers: headersObj,
                text: async function() { return r.body; },
                json: async function() { return JSON.parse(r.body); }
              };
            };
        """.trimIndent()
    }
}
