package nuvstream.cs

import com.lagradost.cloudstream3.MovieLoadResponse
import com.lagradost.cloudstream3.utils.ExtractorLink
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import okhttp3.Headers.Companion.toHeaders
import okhttp3.OkHttpClient
import okhttp3.Request
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import java.io.File
import java.net.URI
import java.security.MessageDigest
import java.util.concurrent.CopyOnWriteArrayList

/** T0.1: the official JAR loads on a desktop JVM and returns a playable link. */
@Tag("live")
class InternetArchiveLiveTest {
    @Test
    fun `official extension searches, loads and returns playable video`() = runBlocking {
        JarPluginLoader.load(jar()).use { plugin ->
            println("Loaded ${plugin.className}: ${plugin.providers.map { it.name }}")
            val api = plugin.providers.single()
            withTimeout(90_000) {
                val results = api.search("title:(\"Night of the Living Dead\") AND format:MPEG4", 1)!!.items
                    .filter { it.name.startsWith("Night of the Living Dead", ignoreCase = true) }
                println("Search: ${results.size} matching results")
                assertTrue(results.isNotEmpty())

                val links = CopyOnWriteArrayList<ExtractorLink>()
                // Archive items can also be audio recordings, so look for one with a video file.
                for (result in results.take(8)) {
                    val details = api.load(result.url) as? MovieLoadResponse ?: continue
                    api.loadLinks(details.dataUrl, false, {}, links::add)
                    println("Details: ${details.name}, ${links.size} links")
                    if (links.any(::isVideo)) break
                }
                val link = links.first(::isVideo)
                val request = Request.Builder().url(link.url).headers(link.getAllHeaders().toHeaders())
                    .header("Range", "bytes=0-1023").build()
                OkHttpClient().newCall(request).execute().use {
                    println("Link: ${link.type} ${link.quality} -> HTTP ${it.code} ${it.header("Content-Type")}")
                    assertEquals(206, it.code)
                    assertTrue(it.header("Content-Type").orEmpty().startsWith("video/"))
                    assertEquals(1024, it.body.bytes().size)
                }
            }
        }
    }

    private fun isVideo(link: ExtractorLink) =
        link.url.substringBefore('?').substringAfterLast('.').lowercase() in setOf("mp4", "mkv", "webm", "ogv", "avi")

    private fun jar(): File {
        val file = File(System.getProperty("cacheDir"), "InternetArchiveProvider.jar")
        if (!file.exists()) {
            file.parentFile.mkdirs()
            file.writeBytes(URI(JAR_URL).toURL().readBytes())
        }
        val hash = MessageDigest.getInstance("SHA-256").digest(file.readBytes()).joinToString("") { "%02x".format(it) }
        assertEquals(JAR_SHA256, hash)
        return file
    }

    private companion object {
        const val JAR_URL = "https://raw.githubusercontent.com/recloudstream/extensions/" +
            "fcb6101ce646951f5055a6aff67ee2e9f3e1fd54/InternetArchiveProvider.jar"
        const val JAR_SHA256 = "765f2f7664630c343420019ee86345451f5c950177b0f0319623282bde9bd58f"
    }
}
