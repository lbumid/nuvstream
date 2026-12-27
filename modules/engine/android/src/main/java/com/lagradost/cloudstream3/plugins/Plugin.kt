package com.lagradost.cloudstream3.plugins

import android.content.Context
import android.content.res.Resources

/**
 * The base class Android extensions extend. It is part of the CloudStream app rather than
 * `library-android`, so the host has to provide it under the same name.
 *
 * Extension settings screens need CloudStream's own UI, so [openSettings] is stored but never shown.
 */
abstract class Plugin : BasePlugin() {
  companion object {
    /** Added to CloudStream's class by the Compose compiler; extensions read it. */
    @JvmField
    val `$stable`: Int = 0
  }

  override fun beforeUnload() {}

  @Throws(Throwable::class)
  open fun load(context: Context) {
    load()
  }

  var resources: Resources? = null

  var openSettings: ((context: Context) -> Unit)? = null
}
