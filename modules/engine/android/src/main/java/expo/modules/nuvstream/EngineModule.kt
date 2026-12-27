package expo.modules.nuvstream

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
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.CopyOnWriteArrayList

class EngineModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NuvstreamEngine")

    AsyncFunction("getNuvioStreams") Coroutine
      { code: String, tmdbId: String, mediaType: String, season: Int?, episode: Int? ->
        NuvioRuntime().getStreams(code, tmdbId, mediaType, season, episode)
      }

    // Phase 0 check. Phase 4 replaces it with the full EngineClient operations.
    AsyncFunction("probeCloudstream") Coroutine { url: String, sha256: String, query: String ->
      withContext(Dispatchers.IO) { withTimeout(90_000) { probe(url, sha256, query) } }
    }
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
}
