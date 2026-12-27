package com.lagradost.cloudstream3.utils

import android.content.Context
import android.content.SharedPreferences

/** Storage for extension settings, kept apart from the app's own database. */
object DataStore {
  fun getSharedPrefs(context: Context): SharedPreferences =
    context.getSharedPreferences("cloudstream_extensions", Context.MODE_PRIVATE)

  fun getDefaultSharedPrefs(context: Context): SharedPreferences =
    context.getSharedPreferences("cloudstream_extensions_default", Context.MODE_PRIVATE)

  fun getFolderName(folder: String, path: String): String = "$folder/$path"
}
