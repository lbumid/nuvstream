package expo.modules.nuvstream

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager

/**
 * Shows a notification so Android keeps the app running while TypeScript downloads files (DL-3).
 * It does no downloading itself.
 */
class DownloadService : Service() {
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val notification = buildNotification(intent?.getStringExtra(EXTRA_TITLE).orEmpty())
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
    if (wakeLock == null) {
      wakeLock = getSystemService(PowerManager::class.java)
        .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nuvstream:downloads")
        .apply { acquire(MAX_RUN_MS) }
    }
    // Stopping is a command too, so it is only handled after startForeground has been called.
    if (intent?.action == ACTION_STOP) {
      stopSelf()
      return START_NOT_STICKY
    }
    // Downloads live in JavaScript, so restarting only the service would achieve nothing.
    return START_NOT_STICKY
  }

  /** Android 15 allows six hours a day, then crashes apps whose service does not stop. */
  override fun onTimeout(startId: Int, fgsType: Int) = stopSelf()

  override fun onDestroy() {
    wakeLock?.takeIf { it.isHeld }?.release()
    wakeLock = null
    super.onDestroy()
  }

  private fun buildNotification(title: String): Notification {
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      getSystemService(NotificationManager::class.java).createNotificationChannel(
        NotificationChannel(CHANNEL_ID, "Downloads", NotificationManager.IMPORTANCE_LOW),
      )
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }
    val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE)
    }
    return builder
      .setContentTitle("Downloading")
      .setContentText(title)
      .setSmallIcon(android.R.drawable.stat_sys_download)
      .setContentIntent(open)
      .setOngoing(true)
      .build()
  }

  companion object {
    private const val CHANNEL_ID = "downloads"
    private const val NOTIFICATION_ID = 4201
    private const val EXTRA_TITLE = "title"
    private const val ACTION_STOP = "nuvstream.downloads.STOP"
    private const val MAX_RUN_MS = 6 * 60 * 60 * 1000L

    fun start(context: Context, title: String) {
      val intent = Intent(context, DownloadService::class.java).putExtra(EXTRA_TITLE, title)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
    }

    fun stop(context: Context) {
      // stopService() before the service reaches startForeground would crash the app.
      context.startService(Intent(context, DownloadService::class.java).setAction(ACTION_STOP))
    }
  }
}
