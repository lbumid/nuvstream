package expo.modules.nuvstream

import com.lagradost.cloudstream3.APIHolder
import com.lagradost.cloudstream3.MainAPI
import com.lagradost.cloudstream3.plugins.BasePlugin
import dalvik.system.PathClassLoader
import org.json.JSONObject
import java.io.File
import java.util.zip.ZipFile

/** Loads the Android build (`.cs3`) of a CloudStream extension. */
object Cs3PluginLoader {
  fun load(file: File): List<MainAPI> {
    // Android 14 and later refuse to load writable dex files.
    check(file.setReadOnly()) { "Could not make ${file.name} read-only" }
    val className = ZipFile(file).use { zip ->
      val manifest = zip.getEntry("manifest.json") ?: error("${file.name} has no manifest.json")
      JSONObject(zip.getInputStream(manifest).bufferedReader().readText()).getString("pluginClassName")
    }
    val loader = PathClassLoader(file.absolutePath, BasePlugin::class.java.classLoader)
    val plugin = loader.loadClass(className).getDeclaredConstructor().newInstance() as BasePlugin
    plugin.filename = file.absolutePath
    plugin.load()
    return APIHolder.allProviders.filter { it.sourcePlugin == file.absolutePath }
  }
}
