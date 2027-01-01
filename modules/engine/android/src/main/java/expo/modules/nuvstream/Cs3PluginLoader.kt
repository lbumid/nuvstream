package expo.modules.nuvstream

import android.content.Context
import com.lagradost.cloudstream3.APIHolder
import com.lagradost.cloudstream3.CloudStreamApp
import com.lagradost.cloudstream3.MainAPI
import com.lagradost.cloudstream3.plugins.BasePlugin
import com.lagradost.cloudstream3.plugins.Plugin
import com.lagradost.cloudstream3.utils.extractorApis
import dalvik.system.PathClassLoader
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.zip.ZipFile

/** Loads and caches the Android build (`.cs3`) of a CloudStream extension. */
object Cs3PluginLoader {
  private class Loaded(val plugin: BasePlugin, val apis: List<MainAPI>)

  private val cache = ConcurrentHashMap<String, Loaded>()
  // One lock for each file, so that a slow extension does not hold up the others.
  private val locks = ConcurrentHashMap<String, Any>()

  private fun lockFor(path: String): Any = locks.getOrPut(path) { Any() }

  fun load(file: File, context: Context): List<MainAPI> {
    val canonical = file.canonicalFile
    return synchronized(lockFor(canonical.path)) {
      // Android 14 and later refuse to load writable dex files.
      check(canonical.setReadOnly()) { "Could not make ${canonical.name} read-only" }
      cache[canonical.path]?.apis ?: loadNew(canonical, context)
    }
  }

  private fun loadNew(file: File, context: Context): List<MainAPI> {
    val className = ZipFile(file).use { zip ->
      val manifest = zip.getEntry("manifest.json") ?: error("${file.name} has no manifest.json")
      JSONObject(zip.getInputStream(manifest).bufferedReader().readText()).getString("pluginClassName")
    }
    CloudStreamApp.context = context.applicationContext
    val loader = PathClassLoader(file.path, BasePlugin::class.java.classLoader)
    val plugin = loader.loadClass(className).getDeclaredConstructor().newInstance() as BasePlugin
    plugin.filename = file.path
    try {
      if (plugin is Plugin) plugin.load(context) else plugin.load()
    } catch (error: Throwable) {
      release(plugin, file.path)
      throw error
    }
    val apis = APIHolder.allProviders.filter { it.sourcePlugin == file.path }.toList()
    // Nothing is kept of a file without providers, so that loading it again adds no duplicates.
    if (apis.isEmpty()) release(plugin, file.path) else cache[file.path] = Loaded(plugin, apis)
    return apis
  }

  /** Takes out everything the file registered, as CloudStream does when it unloads a plugin. */
  fun unload(file: File) {
    val path = file.canonicalFile.path
    synchronized(lockFor(path)) {
      cache.remove(path)?.let { release(it.plugin, path) }
    }
  }

  private fun release(plugin: BasePlugin, path: String) {
    runCatching { plugin.beforeUnload() }.onFailure { PluginGuard.report(it) }
    APIHolder.apis.filter { it.sourcePlugin == path }.forEach { APIHolder.removePluginMapping(it) }
    APIHolder.allProviders.withLock { APIHolder.allProviders.removeAll { it.sourcePlugin == path } }
    extractorApis.withLock { extractorApis.removeAll { it.sourcePlugin == path } }
  }
}
