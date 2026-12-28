package expo.modules.nuvstream

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper

/** One notification for each download, with CloudStream's pause, resume and cancel buttons. */
object DownloadNotifications {
  const val ACTION = "nuvstream.downloads.ACTION"
  const val EXTRA_ID = "id"
  const val EXTRA_ACTION = "action"
  const val CHANNEL_ID = "downloads"
  /** The service's own notification, kept apart and quiet: the downloads have their own. */
  const val SERVICE_CHANNEL_ID = "downloads-running"
  private const val ITEM_ID = 4202
  /** Android discards updates that follow each other too closely, often the one that matters. */
  private const val SETTLE_MS = 400L
  private val handler = Handler(Looper.getMainLooper())
  private val waiting = HashMap<String, Runnable>()

  fun createServiceChannel(context: Context) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      context.getSystemService(NotificationManager::class.java).createNotificationChannel(
        NotificationChannel(SERVICE_CHANNEL_ID, "Downloads running", NotificationManager.IMPORTANCE_MIN),
      )
    }
  }

  fun createChannel(context: Context) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      context.getSystemService(NotificationManager::class.java).createNotificationChannel(
        NotificationChannel(CHANNEL_ID, "Downloads", NotificationManager.IMPORTANCE_LOW),
      )
    }
  }

  /** [progress] is a percentage, or -1 when the size is not known yet. */
  fun show(context: Context, id: String, title: String, text: String, progress: Int, state: String) {
    createChannel(context)
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(context, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(context)
    }
    val open = context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
      PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE)
    }
    builder
      .setContentTitle(title)
      .setContentText(text)
      .setContentIntent(open)
      // A group of its own: in a shared one, Android removes them all when the service stops.
      .setGroup("nuvstream.download.$id")
      .setOnlyAlertOnce(true)
      .setOngoing(state == "downloading")
      .setAutoCancel(state == "completed" || state == "failed")
      .setSmallIcon(
        when (state) {
          "completed" -> android.R.drawable.stat_sys_download_done
          "paused" -> android.R.drawable.ic_media_pause
          "failed" -> android.R.drawable.stat_notify_error
          else -> android.R.drawable.stat_sys_download
        },
      )

    fun button(action: String, label: String) {
      val intent = Intent(ACTION)
        .setPackage(context.packageName)
        .putExtra(EXTRA_ID, id)
        .putExtra(EXTRA_ACTION, action)
      val pending = PendingIntent.getBroadcast(
        context,
        "$id/$action".hashCode(),
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      @Suppress("DEPRECATION")
      builder.addAction(Notification.Action.Builder(0, label, pending).build())
    }

    if (state == "downloading" || state == "paused") {
      builder.setProgress(100, progress.coerceAtLeast(0), progress < 0 && state == "downloading")
      if (state == "downloading") button("pause", "Pause") else button("resume", "Resume")
    }
    if (state == "downloading" || state == "paused" || state == "queued") button("cancel", "Cancel")

    val notification = builder.build()
    post(id) { context.getSystemService(NotificationManager::class.java).notify(id, ITEM_ID, notification) }
  }

  /** Shows only the latest of the states that arrive close together. */
  @Synchronized
  private fun post(id: String, show: () -> Unit) {
    waiting.remove(id)?.let(handler::removeCallbacks)
    val next = Runnable { show() }
    waiting[id] = next
    handler.postDelayed(next, SETTLE_MS)
  }

  @Synchronized
  fun dismiss(context: Context, id: String) {
    waiting.remove(id)?.let(handler::removeCallbacks)
    context.getSystemService(NotificationManager::class.java).cancel(id, ITEM_ID)
  }

  /** Removes what an earlier run of the app left behind, whose buttons no longer do anything. */
  @Synchronized
  fun dismissAll(context: Context) {
    waiting.values.forEach(handler::removeCallbacks)
    waiting.clear()
    val manager = context.getSystemService(NotificationManager::class.java)
    manager.activeNotifications.filter { it.id == ITEM_ID }.forEach { manager.cancel(it.tag, it.id) }
  }
}
