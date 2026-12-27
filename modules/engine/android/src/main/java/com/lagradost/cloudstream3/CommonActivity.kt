package com.lagradost.cloudstream3

import android.app.Activity
import android.os.Handler
import android.os.Looper
import android.widget.Toast
import java.lang.ref.WeakReference

/** Extensions use this to find the screen and to show short messages. */
object CommonActivity {
  private var current: WeakReference<Activity>? = null

  var activity: Activity?
    get() = current?.get()
    set(value) {
      current = value?.let { WeakReference(it) }
    }

  fun showToast(message: String?, duration: Int? = null) {
    showToast(activity, message, duration)
  }

  fun showToast(act: Activity?, message: String?, duration: Int?) {
    if (act == null || message == null) return
    Handler(Looper.getMainLooper()).post {
      Toast.makeText(act, message, duration ?: Toast.LENGTH_SHORT).show()
    }
  }
}
