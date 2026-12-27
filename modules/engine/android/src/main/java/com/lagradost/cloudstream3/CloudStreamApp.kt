package com.lagradost.cloudstream3

import android.content.Context
import com.lagradost.cloudstream3.utils.AppUtils.toJson
import com.lagradost.cloudstream3.utils.DataStore

/**
 * The parts of the CloudStream app that extensions reach into: a context and a key/value store.
 * The names and signatures have to match, because extensions are compiled against them.
 */
class CloudStreamApp {
  companion object {
    var context: Context? = null

    fun <T> setKey(path: String, value: T) {
      val ctx = context ?: return
      val json = (value as Any?)?.toJson() ?: return removeKey(path)
      DataStore.getSharedPrefs(ctx).edit().putString(path, json).apply()
    }

    fun <T> setKey(folder: String, path: String, value: T) = setKey(DataStore.getFolderName(folder, path), value)

    fun removeKey(path: String) {
      val ctx = context ?: return
      DataStore.getSharedPrefs(ctx).edit().remove(path).apply()
    }
  }
}
