package expo.modules.nuvstream

import com.lagradost.cloudstream3.APIHolder
import com.lagradost.cloudstream3.MainAPI
import com.lagradost.cloudstream3.plugins.BasePlugin
import dalvik.system.PathClassLoader
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.zip.ZipFile

/** Loads and caches the Android build (`.cs3`) of a CloudStream extension. */
object Cs3PluginLoader {
  private val cache = ConcurrentHashMap<String, List<MainAPI>>()

  fun load(file: File): List<MainAPI> {
    val canonical = file.canonicalFile
    // Android 14 and later refuse to load writable dex files.
    check(canonical.setReadOnly()) { "Could not make ${canonical.name} read-only" }
    cache[canonical.path]?.let { if (it.isNotEmpty()) return it }

    val className = ZipFile(canonical).use { zip ->
      val manifest = zip.getEntry("manifest.json") ?: error("${canonical.name} has no manifest.json")
      JSONObject(zip.getInputStream(manifest).bufferedReader().readText()).getString("pluginClassName")
    }
    val loader = PathClassLoader(canonical.absolutePath, BasePlugin::class.java.classLoader)
    val plugin = loader.loadClass(className).getDeclaredConstructor().newInstance() as BasePlugin
    plugin.filename = canonical.absolutePath
    plugin.load()
    val apis = APIHolder.allProviders.filter { it.sourcePlugin == canonical.absolutePath }
    if (apis.isNotEmpty()) {
      cache[canonical.path] = apis
    }
    return apis
  }

  fun evict(file: File) {
    cache.remove(file.canonicalFile.path)
  }
}
