package expo.modules.nuvstream.player

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper

/** Names the device that media sound plays on, so its delay can be remembered. Follows NuvioMobile's rules. */
internal class AudioOutput(context: Context, private val onChange: (String?) -> Unit) {
  private val manager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  private val handler = Handler(Looper.getMainLooper())
  private val report = Runnable { onChange(key()) }
  private val callback = object : AudioDeviceCallback() {
    override fun onAudioDevicesAdded(added: Array<out AudioDeviceInfo>) = schedule()
    override fun onAudioDevicesRemoved(removed: Array<out AudioDeviceInfo>) = schedule()
  }

  fun start() = manager.registerAudioDeviceCallback(callback, handler)

  fun stop() {
    manager.unregisterAudioDeviceCallback(callback)
    handler.removeCallbacks(report)
  }

  fun key(): String? {
    val device = routed() ?: manager.getDevices(AudioManager.GET_DEVICES_OUTPUTS).minByOrNull { rank(it.type) } ?: return null
    // Speakers inside the phone report its model name, which adds nothing.
    val name = if (rank(device.type) == SPEAKER) "" else device.productName?.toString()?.trim()?.lowercase().orEmpty()
    return "${device.type}:$name"
  }

  /** Several devices can come and go within one switch. */
  private fun schedule() {
    handler.removeCallbacks(report)
    handler.postDelayed(report, SETTLE_MS)
  }

  private fun routed(): AudioDeviceInfo? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return null
    val media = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_MEDIA)
      .setContentType(AudioAttributes.CONTENT_TYPE_MOVIE)
      .build()
    return runCatching { manager.getAudioDevicesForAttributes(media).firstOrNull() }.getOrNull()
  }

  /** Lower is likelier to carry media while several outputs are connected. */
  @SuppressLint("InlinedApi")
  private fun rank(type: Int) = when (type) {
    AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_BLE_HEADSET, AudioDeviceInfo.TYPE_BLE_SPEAKER -> 0
    AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES -> 1
    AudioDeviceInfo.TYPE_USB_HEADSET, AudioDeviceInfo.TYPE_USB_DEVICE -> 2
    AudioDeviceInfo.TYPE_HDMI, AudioDeviceInfo.TYPE_HDMI_ARC, AudioDeviceInfo.TYPE_HDMI_EARC -> 3
    AudioDeviceInfo.TYPE_BUILTIN_SPEAKER -> SPEAKER
    else -> 100
  }

  private companion object {
    const val SETTLE_MS = 700L
    const val SPEAKER = 10
  }
}
