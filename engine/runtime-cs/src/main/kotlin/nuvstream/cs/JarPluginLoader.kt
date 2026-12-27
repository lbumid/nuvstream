package nuvstream.cs

import com.lagradost.cloudstream3.APIHolder
import com.lagradost.cloudstream3.MainAPI
import com.lagradost.cloudstream3.plugins.BasePlugin
import java.io.File
import java.lang.reflect.Modifier
import java.net.URLClassLoader
import java.util.jar.JarFile

class PluginLoadException(message: String, cause: Throwable? = null) : Exception(message, cause)

class LoadedPlugin internal constructor(
    val className: String,
    val providers: List<MainAPI>,
    private val plugin: BasePlugin,
    private val loader: URLClassLoader,
) : AutoCloseable {
    override fun close() {
        try {
            plugin.beforeUnload()
        } finally {
            providers.forEach { APIHolder.allProviders.remove(it) }
            loader.close()
        }
    }
}

/** Loads the JVM build (`jarUrl`) of a CloudStream extension. */
object JarPluginLoader {
    fun load(file: File): LoadedPlugin {
        val loader = URLClassLoader(arrayOf(file.toURI().toURL()), BasePlugin::class.java.classLoader)
        try {
            val type = findPluginClass(file, loader)
            val plugin = type.getDeclaredConstructor().newInstance()
            plugin.filename = file.absolutePath
            plugin.load()
            val providers = APIHolder.allProviders.filter { it.sourcePlugin == file.absolutePath }
            return LoadedPlugin(type.name, providers, plugin, loader)
        } catch (error: Throwable) {
            loader.close()
            if (error is PluginLoadException) throw error
            // Extensions may fail with linkage errors as well as exceptions.
            throw PluginLoadException("Could not load ${file.name}: $error", error)
        }
    }

    /** Unlike `.cs3` files, published JARs have no manifest naming the plugin class. */
    private fun findPluginClass(file: File, loader: ClassLoader): Class<out BasePlugin> {
        val names = JarFile(file).use { jar ->
            jar.entries().asSequence().map { it.name }
                .filter { it.endsWith(".class") && '$' !in it && !it.startsWith("META-INF/") }
                .map { it.removeSuffix(".class").replace('/', '.') }.toList()
        }
        val found = names.mapNotNull { name ->
            val type = try {
                Class.forName(name, false, loader)
            } catch (_: LinkageError) {
                null // A class that needs Android cannot be the JVM entry point.
            }
            type?.takeIf { BasePlugin::class.java.isAssignableFrom(it) && !Modifier.isAbstract(it.modifiers) }
        }
        val type = found.singleOrNull()
            ?: throw PluginLoadException("Expected one plugin class in ${file.name}, found ${found.map { it.name }}")
        return type.asSubclass(BasePlugin::class.java)
    }
}
