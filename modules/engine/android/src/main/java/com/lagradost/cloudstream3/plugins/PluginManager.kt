package com.lagradost.cloudstream3.plugins

data class PluginData(
  val internalName: String,
  val url: String?,
  val isOnline: Boolean,
  val filePath: String,
  val version: Int,
)

/** Extensions use this to restart themselves. Nuvstream decides that itself, so they are told of none. */
object PluginManager {
  fun getPluginsOnline(): Array<PluginData> = emptyArray()

  fun unloadPlugin(absolutePath: String) = Unit
}
