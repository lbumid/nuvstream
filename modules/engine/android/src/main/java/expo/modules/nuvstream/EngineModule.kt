package expo.modules.nuvstream

import android.net.Uri
import com.dokar.quickjs.quickJs
import com.lagradost.cloudstream3.MovieLoadResponse
import com.lagradost.cloudstream3.utils.ExtractorLink
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import nuvstream.nuvio.NuvioRuntime
import okhttp3.OkHttp
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Thin native runtime bridge. Only holds operations TypeScript cannot perform:
 * - Running/test-loading CloudStream (.cs3) via PathClassLoader
 * - Running/test-loading Nuvio JS plugins via QuickJS
 * - Marking plugin files read-only inside app-private storage (Android 14+ DEX rule)
 * - Recording uncaught native/Kotlin crashes for safe mode (2 crashes within 60s)
 */
class EngineModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NuvstreamEngine")

    OnCreate {
      installCrashHandler()
    }

    AsyncFunction("getNuvioStreams") Coroutine
      { code: String, tmdbId: String, mediaType: String, season: Int?, episode: Int? ->
        NuvioRuntime().getStreams(code, tmdbId, mediaType, season, episode)
      }

    AsyncFunction("testLoadNuvio") Coroutine { code: String ->
      withContext(Dispatchers.Default) {
        withTimeout(TEST_TIMEOUT_MS) {
          quickJs(Dispatchers.Default) {
            evaluate<Any?>("globalThis.global = globalThis.window = globalThis.self = globalThis;")
            evaluate<Any?>("var module={exports:{}};var exports=module.exports;(function(){\n$code\n})();")
            val ok = evaluate<Boolean>(
              "typeof (module.exports.getStreams || globalThis.getStreams) === 'function'",
            )
            check(ok == true) { "Plugin does not export getStreams()" }
          }
          true
        }
      }
    }

    AsyncFunction("testLoadCloudstream") Coroutine { pathOrUri: String ->
      withContext(Dispatchers.IO) {
        withTimeout(TEST_TIMEOUT_MS) {
          val file = resolvePrivateFile(pathOrUri)
          check(file.exists()) { "Plugin file does not exist: ${file.name}" }
          val apis = Cs3PluginLoader.load(file)
          check(apis.isNotEmpty()) { "Extension registered no CloudStream providers" }
          apis.map { it.name }
        }
      }
    }

    AsyncFunction("setFileReadOnly") { pathOrUri: String ->
      val file = resolvePrivateFile(pathOrUri)
      check(file.exists()) { "File does not exist: ${file.name}" }
      check(file.setReadOnly()) { "Could not mark ${file.name} read-only" }
      true
    }

    AsyncFunction("getSafeModeState") {
      val state = pruneExpiredCrashes(readCrashState(), System.currentTimeMillis())
      writeCrashState(state)
      state.toMap()
    }

    AsyncFunction("exitSafeMode") {
      val cleared = CrashState(active = false, crashTimestamps = emptyList(), triggeredAt = null)
      writeCrashState(cleared)
      cleared.toMap()
    }

    // Phase 0 check. Phase 2 replaces it with full CloudStream browse/load/links.
    AsyncFunction("probeCloudstream") Coroutine { url: String, sha256: String, query: String ->
      withContext(Dispatchers.IO) { withTimeout(90_000) { probe(url, sha256, query) } }
    }
  }

  private fun resolvePrivateFile(pathOrUri: String): File {
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    val rawPath = if (pathOrUri.startsWith("file://")) {
      Uri.parse(pathOrUri).path ?: throw IllegalArgumentException("Invalid file URI: $pathOrUri")
    } else {
      pathOrUri
    }
    val file = File(rawPath).canonicalFile
    val allowedRoots = listOf(context.filesDir, context.cacheDir, context.codeCacheDir)
      .map { it.canonicalFile.path + File.separator }
    check(allowedRoots.any { file.path.startsWith(it) }) {
      "Refusing to access path outside app-private storage"
    }
    return file
  }

  private fun safeModeFile(): File {
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    return File(context.filesDir, "safe-mode.json")
  }

  private fun installCrashHandler() {
    if (!crashHandlerInstalled.compareAndSet(false, true)) return
    val previous = Thread.getDefaultUncaughtExceptionHandler()
    Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
      runCatching { recordCrash(System.currentTimeMillis()) }
      previous?.uncaughtException(thread, throwable)
    }
  }

  private fun recordCrash(nowMs: Long) {
    val current = readCrashState()
    val recent = (current.crashTimestamps + nowMs).filter { nowMs - it in 0..CRASH_WINDOW_MS }
    val active = current.active || recent.size >= CRASH_THRESHOLD
    writeCrashState(
      CrashState(
        active = active,
        crashTimestamps = recent,
        triggeredAt = if (active) (current.triggeredAt ?: nowMs) else null,
      ),
    )
  }

  private fun pruneExpiredCrashes(state: CrashState, nowMs: Long): CrashState =
    state.copy(crashTimestamps = state.crashTimestamps.filter { nowMs - it in 0..CRASH_WINDOW_MS })

  private fun readCrashState(): CrashState = runCatching {
    val file = safeModeFile()
    if (!file.exists()) return CrashState()
    val obj = JSONObject(file.readText(Charsets.UTF_8))
    val arr = obj.optJSONArray("crashTimestamps") ?: JSONArray()
    val timestamps = (0 until arr.length()).map { arr.getLong(it) }
    CrashState(
      active = obj.optBoolean("active", false),
      crashTimestamps = timestamps,
      triggeredAt = if (obj.has("triggeredAt") && !obj.isNull("triggeredAt")) obj.getLong("triggeredAt") else null,
    )
  }.getOrDefault(CrashState())

  private fun writeCrashState(state: CrashState) {
    val file = safeModeFile()
    val obj = JSONObject()
      .put("active", state.active)
      .put("crashTimestamps", JSONArray(state.crashTimestamps))
      .put("triggeredAt", state.triggeredAt ?: JSONObject.NULL)
    file.writeText(obj.toString(), Charsets.UTF_8)
  }

  private suspend fun probe(url: String, sha256: String, query: String): Map<String, Any?> {
    val client = OkHttpClient()
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    val file = File(context.codeCacheDir, "$sha256.cs3")
    if (!file.exists()) {
      val bytes = client.newCall(Request.Builder().url(url).build()).execute().use { it.body.bytes() }
      val actual = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
      check(actual == sha256) { "Hash mismatch: $actual" }
      file.writeBytes(bytes)
    }
    val api = Cs3PluginLoader.load(file).first()
    val results = api.search(query, 1)?.items.orEmpty()
    val links = CopyOnWriteArrayList<ExtractorLink>()
    for (result in results.take(8)) {
      val details = api.load(result.url) as? MovieLoadResponse ?: continue
      api.loadLinks(details.dataUrl, false, {}, links::add)
      if (links.any(::isVideo)) break
    }
    val link = links.firstOrNull(::isVideo) ?: error("No video link in ${results.size} results")
    val request = Request.Builder().url(link.url).header("Range", "bytes=0-1023").build()
    return client.newCall(request).execute().use {
      mapOf(
        "provider" to api.name, "results" to results.size, "links" to links.size,
        "status" to it.code, "contentType" to it.header("Content-Type"), "okhttp" to OkHttp.VERSION,
      )
    }
  }

  private fun isVideo(link: ExtractorLink) =
    link.url.substringBefore('?').substringAfterLast('.').lowercase() in setOf("mp4", "mkv", "webm", "ogv", "avi")

  private data class CrashState(
    val active: Boolean = false,
    val crashTimestamps: List<Long> = emptyList(),
    val triggeredAt: Long? = null,
  ) {
    fun toMap(): Map<String, Any?> = mapOf(
      "active" to active,
      "crashTimestamps" to crashTimestamps,
      "triggeredAt" to triggeredAt,
    )
  }

  private companion object {
    const val CRASH_WINDOW_MS = 60_000L
    const val CRASH_THRESHOLD = 2
    const val TEST_TIMEOUT_MS = 30_000L
    val crashHandlerInstalled = AtomicBoolean(false)
  }
}
