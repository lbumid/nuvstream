package nuvstream.nuvio

import com.dokar.quickjs.QuickJs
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
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.Dns
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec

class NuvioPluginException(message: String) : Exception(message)

/**
 * Runs one Nuvio-format plugin call in a fresh QuickJS context with SSRF-guarded fetch,
 * settings, crypto, and the bundled JavaScript globals and libraries (`cheerio`, `crypto-js`).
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

    /** Returns the plugin's raw JSON array result. [tmdbApiKey] is readable by the plugin, as in Nuvio. */
    suspend fun getStreams(
        code: String,
        tmdbId: String,
        mediaType: String,
        season: Int? = null,
        episode: Int? = null,
        settingsJson: String = "{}",
        scraperId: String = "",
        tmdbApiKey: String = "",
    ): String = CONCURRENCY.withPermit {
        withContext(dispatcher) {
            withTimeout(timeoutMs) {
                val result = CompletableDeferred<String>()
                quickJs(dispatcher) {
                    function("__resolve") { args ->
                        result.complete(args[0] as String)
                        null
                    }
                    function("__reject") { args ->
                        result.completeExceptionally(NuvioPluginException(args[0].toString()))
                        null
                    }
                    loadPlugin(code, settingsJson, scraperId, tmdbApiKey)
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

    /** Loads the plugin exactly as [getStreams] does, without calling it. */
    suspend fun testLoad(code: String): Boolean = withContext(dispatcher) {
        withTimeout(timeoutMs) {
            quickJs(dispatcher) {
                loadPlugin(code, "{}", "", "")
                val ok = evaluate<Boolean>("typeof (module.exports.getStreams || globalThis.getStreams) === 'function'")
                check(ok) { "Plugin does not export getStreams()" }
                true
            }
        }
    }

    /** The plugin's `onSettings()` form as a JSON array, or `[]` when it has none. */
    suspend fun getSettingsLayout(code: String): String = withContext(dispatcher) {
        withTimeout(timeoutMs) {
            val result = CompletableDeferred<String>()
            quickJs(dispatcher) {
                function("__resolve") { args ->
                    result.complete(args[0] as String)
                    null
                }
                function("__reject") { args ->
                    result.completeExceptionally(NuvioPluginException(args[0].toString()))
                    null
                }
                loadPlugin(code, "{}", "", "")
                evaluate<Any?>(
                    """(async function(){try{
                      var f=module.exports.onSettings||globalThis.onSettings;
                      __resolve(JSON.stringify(typeof f==="function"?(await f())||[]:[]));
                    }catch(e){__reject(String(e&&e.message||e));}})();""",
                )
                result.await()
            }
        }
    }

    private suspend fun QuickJs.loadPlugin(
        code: String,
        settingsJson: String,
        scraperId: String,
        tmdbApiKey: String,
    ) {
        val bodies = ConcurrentHashMap<Long, ByteArray>()
        asyncFunction("__sleep") { args ->
            delay((args[0] as Number).toLong().coerceIn(0, 60_000))
            null
        }
        asyncFunction("__fetch") { args -> fetch(args[0] as String, bodies) }
        function("__fetchBody") { args ->
            Base64.getEncoder().encodeToString(bodies[(args[0] as Number).toLong()] ?: ByteArray(0))
        }
        function("__digestHex") { args ->
            MessageDigest.getInstance(digestName(args[0] as String)).digest((args[1] as String).unhex()).hex()
        }
        function("__hmacHex") { args ->
            hmac(args[0] as String, (args[1] as String).unhex(), (args[2] as String).unhex()).hex()
        }
        function("__aesHex") { args ->
            aes(
                encrypt = args[0] as Boolean,
                name = args[1] as String,
                key = (args[2] as String).unhex(),
                iv = (args[3] as String).unhex(),
                data = (args[4] as String).unhex(),
                aad = (args[5] as String).unhex(),
                tagBits = (args[6] as Number).toInt(),
            ).hex()
        }
        function("__pbkdf2Hex") { args ->
            pbkdf2(
                hash = args[0] as String,
                password = (args[1] as String).unhex(),
                salt = (args[2] as String).unhex(),
                iterations = (args[3] as Number).toInt(),
                bytes = (args[4] as Number).toInt() / 8,
            ).hex()
        }
        function("__randomHex") { args ->
            ByteArray((args[0] as Number).toInt()).also(SecureRandom()::nextBytes).hex()
        }
        evaluate<Any?>(bytecode ?: compile(RUNTIME, "runtime.js").also { bytecode = it })
        evaluate<Any?>(
            "globalThis.settings = globalThis.SCRAPER_SETTINGS = " +
                "JSON.parse(${JsonPrimitive(settingsJson.ifBlank { "{}" })});" +
                "globalThis.SCRAPER_ID = ${JsonPrimitive(scraperId)};" +
                "globalThis.TMDB_API_KEY = ${JsonPrimitive(tmdbApiKey)};" +
                "globalThis.getSetting = function(k, d){ return Object.prototype.hasOwnProperty.call(settings, k) ? settings[k] : d; };",
        )
        evaluate<Any?>("var module={exports:{}};var exports=module.exports;(function(){\n$code\n})();")
    }

    private suspend fun fetch(requestJson: String, bodies: MutableMap<Long, ByteArray>): String =
        runInterruptible(Dispatchers.IO) {
            val spec = Json.parseToJsonElement(requestJson).jsonObject
            val method = spec.getValue("method").jsonPrimitive.content
            val request = Request.Builder().url(spec.getValue("url").jsonPrimitive.content)
                .header("User-Agent", DEFAULT_USER_AGENT)
            spec.getValue("headers").jsonObject.forEach { (k, v) -> request.header(k, v.jsonPrimitive.content) }
            val text = spec.getValue("body").jsonPrimitive.contentOrNull
            val payload = when {
                text == null && method in setOf("POST", "PUT", "PATCH") -> ByteArray(0)
                text == null -> null
                spec.getValue("binary").jsonPrimitive.boolean -> Base64.getDecoder().decode(text)
                else -> text.toByteArray()
            }
            val manual = spec.getValue("manualRedirect").jsonPrimitive.boolean
            if (manual) request.tag(SsrfGuard.ManualRedirect::class.java, SsrfGuard.ManualRedirect)
            val http = if (manual) client.newBuilder().followRedirects(false).build() else client
            http.newCall(request.method(method, payload?.toRequestBody()).build()).execute().use { response ->
                val bytes = response.body.bytes()
                val id = NEXT_BODY.incrementAndGet()
                bodies[id] = bytes
                buildJsonObject {
                    put("id", id)
                    put("status", response.code)
                    put("statusText", response.message)
                    put("url", response.request.url.toString())
                    put("body", String(bytes, response.body.contentType()?.charset() ?: Charsets.UTF_8))
                    put("headers", buildJsonObject {
                        response.headers.names().forEach { name ->
                            put(name.lowercase(), response.headers.values(name).joinToString(", "))
                        }
                    })
                }.toString()
            }
        }

    private fun digestName(algorithm: String): String = when (algorithm.uppercase().replace("-", "")) {
        "SHA256" -> "SHA-256"
        "SHA1" -> "SHA-1"
        "SHA384" -> "SHA-384"
        "SHA512" -> "SHA-512"
        "MD5" -> "MD5"
        else -> throw IllegalArgumentException("Unsupported digest algorithm: $algorithm")
    }

    private fun hmac(hash: String, key: ByteArray, data: ByteArray): ByteArray {
        val name = "Hmac" + digestName(hash).replace("-", "")
        // Java rejects an empty key; HMAC pads keys with zeros, so one zero byte is the same key.
        return Mac.getInstance(name).apply { init(SecretKeySpec(key.ifEmpty { ByteArray(1) }, name)) }.doFinal(data)
    }

    private fun aes(
        encrypt: Boolean, name: String, key: ByteArray, iv: ByteArray, data: ByteArray, aad: ByteArray, tagBits: Int,
    ): ByteArray {
        val gcm = name == "AES-GCM"
        val transform = if (name == "AES-CBC") "AES/CBC/PKCS5Padding" else "${name.replace('-', '/')}/NoPadding"
        val cipher = Cipher.getInstance(transform)
        cipher.init(
            if (encrypt) Cipher.ENCRYPT_MODE else Cipher.DECRYPT_MODE,
            SecretKeySpec(key, "AES"),
            if (gcm) GCMParameterSpec(tagBits, iv) else IvParameterSpec(iv),
        )
        if (gcm && aad.isNotEmpty()) cipher.updateAAD(aad)
        return cipher.doFinal(data)
    }

    /** PBKDF2 over raw bytes; Java's own version only accepts text passwords. */
    private fun pbkdf2(hash: String, password: ByteArray, salt: ByteArray, iterations: Int, bytes: Int): ByteArray {
        var out = ByteArray(0)
        var block = 1
        while (out.size < bytes) {
            var u = hmac(hash, password, salt + ByteBuffer.allocate(4).putInt(block++).array())
            val t = u.copyOf()
            repeat(iterations - 1) {
                u = hmac(hash, password, u)
                for (i in t.indices) t[i] = (t[i].toInt() xor u[i].toInt()).toByte()
            }
            out += t
        }
        return out.copyOf(bytes)
    }

    private fun ByteArray.ifEmpty(other: () -> ByteArray) = if (isEmpty()) other() else this
    private fun ByteArray.hex() = joinToString("") { "%02x".format(it) }
    private fun String.unhex() = ByteArray(length / 2) { substring(it * 2, it * 2 + 2).toInt(16).toByte() }

    private companion object {
        val CONCURRENCY = Semaphore(10)
        val NEXT_BODY = AtomicLong()
        const val DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"

        /** Built from modules/engine/nuvio-runtime by `npm run build:nuvio-runtime`. */
        val RUNTIME: String by lazy {
            NuvioRuntime::class.java.getResourceAsStream("/nuvstream/nuvio/runtime.js")!!
                .use { it.readBytes().decodeToString() }
        }

        /** Compiled once, because parsing the bundled libraries for every plugin call is slow. */
        @Volatile
        var bytecode: ByteArray? = null
    }
}
