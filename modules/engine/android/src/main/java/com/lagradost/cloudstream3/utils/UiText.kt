package com.lagradost.cloudstream3.utils

import android.content.Context

class UiText(private val value: String) {
  fun asString(context: Context): String = value
}
