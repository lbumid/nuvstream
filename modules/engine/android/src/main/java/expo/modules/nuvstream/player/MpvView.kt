package expo.modules.nuvstream.player

import android.content.Context
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/** The picture of an [MpvPlayer]. */
class MpvView(context: Context, appContext: AppContext) : ExpoView(context, appContext), SurfaceHolder.Callback {
  private val surfaceView = SurfaceView(context)
  private var attached = false

  var player: MpvPlayer? = null
    set(value) {
      if (field === value) return
      release()
      field = value
      value?.setFit(fit)
      value?.onPlayingChanged = { surfaceView.keepScreenOn = it }
      surfaceView.keepScreenOn = value?.playing == true
      attach()
    }

  var fit = "contain"
    set(value) {
      field = value
      player?.setFit(value)
    }

  init {
    surfaceView.holder.addCallback(this)
    addView(surfaceView, LayoutParams(MATCH_PARENT, MATCH_PARENT))
  }

  private fun attach() {
    val holder = surfaceView.holder
    if (attached || !holder.surface.isValid) return
    val player = player ?: return
    attached = true
    player.attach(holder.surface, holder.surfaceFrame.width(), holder.surfaceFrame.height())
  }

  private fun release() {
    if (attached) player?.detach()
    attached = false
  }

  override fun surfaceCreated(holder: SurfaceHolder) = attach()

  override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
    player?.resize(width, height)
  }

  override fun surfaceDestroyed(holder: SurfaceHolder) = release()
}
