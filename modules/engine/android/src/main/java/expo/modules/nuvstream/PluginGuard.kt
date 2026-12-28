package expo.modules.nuvstream

import android.os.Handler
import android.os.Looper
import android.util.Log

/**
 * Extensions are third-party code that can start their own threads and post work to the main one.
 * An error thrown there is outside every try block here, and would close the app.
 */
object PluginGuard {
  private val SYSTEM = listOf("java.", "javax.", "android.", "dalvik.", "com.android.", "libcore.", "jdk.", "sun.")
  private var guarding = false

  /** True when the error passed through a class that only an extension's own loader knows. */
  fun fromExtension(error: Throwable): Boolean {
    val app = PluginGuard::class.java.classLoader
    return generateSequence(error) { it.cause }.take(10).any { cause ->
      cause.stackTrace.any { frame ->
        SYSTEM.none(frame.className::startsWith) &&
          runCatching { Class.forName(frame.className, false, app) }.exceptionOrNull() is ClassNotFoundException
      }
    }
  }

  fun report(error: Throwable) {
    Log.e("PluginGuard", "Ignored a crash in an extension", error)
  }

  /** Keeps the main thread running after an extension's error; any other error still ends the app. */
  @Synchronized
  fun guardMainThread() {
    if (guarding) return
    guarding = true
    Handler(Looper.getMainLooper()).post {
      while (true) {
        try {
          Looper.loop()
        } catch (error: Throwable) {
          if (!fromExtension(error)) throw error
          report(error)
        }
      }
    }
  }
}
