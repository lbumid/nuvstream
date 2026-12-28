package expo.modules.nuvstream.player

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.view.View
import android.widget.FrameLayout
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.Tracks
import androidx.media3.common.text.CueGroup
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.decoder.ffmpeg.FfmpegAudioRenderer
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.ForwardingRenderer
import androidx.media3.exoplayer.Renderer
import androidx.media3.exoplayer.RenderersFactory
import androidx.media3.exoplayer.audio.AudioRendererEventListener
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.MediaSource
import androidx.media3.exoplayer.text.TextOutput
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.extractor.mkv.MatroskaExtractor
import androidx.media3.extractor.text.SubtitleParser
import androidx.media3.ui.PlayerView
import com.nuvio.tv.libass.media.AssHandler
import com.nuvio.tv.libass.media.extractor.AssMatroskaExtractor
import com.nuvio.tv.libass.media.parser.AssSubtitleParserFactory
import com.nuvio.tv.libass.media.render.AssRenderersFactory
import com.nuvio.tv.libass.media.widget.AssSubtitleSurfaceView
import expo.modules.video.VideoPlayerHook
import expo.modules.video.player.VideoPlayer
import expo.modules.video.records.VideoSource
import java.lang.ref.WeakReference
import java.util.ArrayList

/** Adds what expo-video lacks: FFmpeg audio, sound effects, delays, styled subtitles, ClearKey and cue events. */
@OptIn(UnstableApi::class)
internal class ExoPlayerHook : VideoPlayerHook(), Player.Listener {
  private val ass = if (PlayerOptions.current.styledSubtitles) runCatching { AssHandler() }.getOrNull() else null
  private val cueTimes = EmbeddedCueTimes()
  private var owner: VideoPlayer? = null
  private var view: PlayerView? = null
  private var overlay: AssSubtitleSurfaceView? = null
  private var styledTrack = false
  private var styledFile = false
  private val overlayLayout = View.OnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> placeOverlay() }

  override fun renderersFactory(context: Context): RenderersFactory {
    val factory = PlayerRenderersFactory(context)
      .forceEnableMediaCodecAsynchronousQueueing()
      .setEnableDecoderFallback(true)
    return if (ass != null) AssRenderersFactory(ass, factory) else factory
  }

  override fun mediaSourceFactory(context: Context, source: VideoSource, dataSourceFactory: DataSource.Factory): MediaSource.Factory {
    cueTimes.clear()
    val parsers = ass?.let(::StyledSubtitleParserFactory)
    val extractors = CueTimingExtractorsFactory(DefaultExtractorsFactory(), cueTimes) { extractor ->
      if (ass != null && parsers != null && extractor.underlyingImplementation is MatroskaExtractor) {
        AssMatroskaExtractor(parsers, ass)
      } else {
        extractor
      }
    }
    val factory = DefaultMediaSourceFactory(dataSourceFactory, extractors)
    parsers?.let(factory::setSubtitleParserFactory)
    PlayerOptions.clearKeys[source.uri.toString()]?.let { keys ->
      val drm = ClearKeyDrmSessionManager(keys)
      factory.setDrmSessionManagerProvider { drm }
    }
    return AudioDelayMediaSourceFactory(factory) { PlayerOptions.audioDelayUs }
  }

  override fun onCreated(owner: VideoPlayer, player: ExoPlayer) {
    this.owner = owner
    active = WeakReference(this)
    player.addListener(this)
    ass?.init(player)
    applyOptions()
  }

  override fun onViewChanged(view: PlayerView?) {
    if (this.view === view) return
    this.view?.let {
      it.subtitleView?.visibility = View.VISIBLE
      it.contentFrame()?.removeOnLayoutChangeListener(overlayLayout)
      overlay?.let { child -> it.overlayFrameLayout?.removeView(child) }
    }
    ass?.videoFrameCallback = null
    overlay = null
    this.view = view ?: return
    if (ass == null) return
    val container = view.overlayFrameLayout ?: return
    val child = AssSubtitleSurfaceView(container.context, ass)
    ass.videoFrameCallback = { presentationTimeUs, releaseTimeNs -> child.requestRender(presentationTimeUs, releaseTimeNs) }
    container.addView(child, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
    overlay = child
    showOverlay()
    view.contentFrame()?.addOnLayoutChangeListener(overlayLayout)
    container.post(::placeOverlay)
  }

  override fun onReleased() {
    if (active?.get() === this) active = null
    onViewChanged(null)
    owner = null
    ass?.release()
  }

  override fun onCues(cueGroup: CueGroup) {
    if (!PlayerOptions.current.drawsCues) return
    val pictures = cueGroup.cues.any { it.bitmap != null }
    // Picture subtitles can only be drawn by the player itself.
    view?.subtitleView?.visibility = if (pictures) View.VISIBLE else View.INVISIBLE
    val text = if (pictures) "" else cueGroup.cues.mapNotNull { it.text?.toString()?.trim() }.filter { it.isNotEmpty() }.joinToString("\n")
    owner?.emit("cuesChange", mapOf("text" to text))
  }

  override fun onPlayerErrorChanged(error: PlaybackException?) {
    PlayerOptions.errorCode = error?.errorCode ?: 0
  }

  override fun onTracksChanged(tracks: Tracks) {
    styledTrack = tracks.groups.any { group ->
      group.type == C.TRACK_TYPE_TEXT && (0 until group.length).any { group.isTrackSelected(it) && group.getTrackFormat(it).isStyled() }
    }
    showOverlay()
    // ExoPlayer plays on with sound alone, and no error, when the phone cannot decode the picture.
    if (tracks.containsType(C.TRACK_TYPE_VIDEO) && !tracks.isTypeSupported(C.TRACK_TYPE_VIDEO, true)) owner?.emit("videoUnsupported")
  }

  private fun applyOptions() {
    val handler = ass ?: return
    val scale = PlayerOptions.current.styledSubtitleScale.coerceIn(0.25f, 3f)
    handler.audioDelayUs = PlayerOptions.audioDelayUs
    handler.subtitleDelayUs = PlayerOptions.subtitleDelayUs
    handler.renderCallback = { it?.setFontScale(scale) }
    handler.render?.setFontScale(scale)
    overlay?.invalidateSubtitles()
  }

  /** libass leaves its last picture on screen, so the overlay is hidden while no styled subtitle is chosen. */
  private fun showOverlay() {
    overlay?.visibility = if (styledTrack || styledFile) View.VISIBLE else View.INVISIBLE
  }

  private fun PlayerView.contentFrame(): View? = findViewById(androidx.media3.ui.R.id.exo_content_frame)

  /** Tells libass where the video is inside the overlay, which covers the whole view. */
  private fun placeOverlay() {
    val frame = view?.contentFrame() ?: return
    val child = overlay ?: return
    val container = child.parent as? View ?: return
    if (frame.width <= 0 || container.width <= 0) return
    ass?.setMargins(frame.top, container.height - frame.bottom, frame.left, container.width - frame.right)
    ass?.setUseMargins(false)
    child.invalidateSubtitles()
  }

  companion object {
    @Volatile
    private var active: WeakReference<ExoPlayerHook>? = null

    fun optionsChanged() {
      active?.get()?.let { hook -> Handler(Looper.getMainLooper()).post(hook::applyOptions) }
    }

    fun cueTimes(): List<List<Double>> = active?.get()?.cueTimes?.seconds().orEmpty()

    /** Shows a styled subtitle file, or none. False when libass is off, so something else has to draw it. */
    fun setStyledSubtitle(text: String?): Boolean {
      val hook = active?.get() ?: return false
      val handler = hook.ass ?: return false
      return runCatching {
        if (text == null) handler.clearExternalTrack() else handler.setExternalTrack(text.toByteArray())
        hook.styledFile = text != null
        Handler(Looper.getMainLooper()).post {
          hook.showOverlay()
          hook.overlay?.invalidateSubtitles()
        }
      }.isSuccess
    }
  }
}

private fun Format.isStyled() = sampleMimeType == MimeTypes.TEXT_SSA || codecs == MimeTypes.TEXT_SSA

/** Gives libass the tracks whose format only says "SSA" in its codecs. */
@OptIn(UnstableApi::class)
private class StyledSubtitleParserFactory(handler: AssHandler) : SubtitleParser.Factory {
  private val delegate = AssSubtitleParserFactory(handler)

  override fun supportsFormat(format: Format) = delegate.supportsFormat(normalize(format))
  override fun getCueReplacementBehavior(format: Format) = delegate.getCueReplacementBehavior(normalize(format))
  override fun create(format: Format): SubtitleParser = delegate.create(normalize(format))

  private fun normalize(format: Format) =
    if (format.codecs == MimeTypes.TEXT_SSA && format.sampleMimeType != MimeTypes.TEXT_SSA) {
      format.buildUpon().setSampleMimeType(MimeTypes.TEXT_SSA).build()
    } else {
      format
    }
}

@OptIn(UnstableApi::class)
private class PlayerRenderersFactory(context: Context) : DefaultRenderersFactory(context) {
  override fun buildAudioSink(context: Context, enableFloatOutput: Boolean, enableAudioTrackPlaybackParams: Boolean): AudioSink =
    DefaultAudioSink.Builder(context)
      .setEnableFloatOutput(enableFloatOutput)
      .setEnableAudioTrackPlaybackParams(enableAudioTrackPlaybackParams)
      .setAudioProcessors(
        arrayOf(
          DownmixAudioProcessor { PlayerOptions.current.channels },
          GainAudioProcessor { PlayerOptions.current.gainDb },
          NightModeAudioProcessor { PlayerOptions.nightMode },
        ),
      )
      .build()

  // Puts FFmpeg ahead of the platform audio decoders. It can't go after them: ExoPlayer hands a whole track
  // group to one renderer, and an HLS group mixing AAC with AC-3 would go to the platform one, which then
  // fails on AC-3. FFmpeg cannot decrypt, so protected audio still goes to the platform decoders.
  override fun buildAudioRenderers(
    context: Context,
    extensionRendererMode: Int,
    mediaCodecSelector: MediaCodecSelector,
    enableDecoderFallback: Boolean,
    audioSink: AudioSink,
    eventHandler: Handler,
    eventListener: AudioRendererEventListener,
    out: ArrayList<Renderer>,
  ) {
    out.add(FfmpegAudioRenderer(eventHandler, eventListener, audioSink))
    super.buildAudioRenderers(context, extensionRendererMode, mediaCodecSelector, enableDecoderFallback, audioSink, eventHandler, eventListener, out)
  }

  override fun buildTextRenderers(
    context: Context,
    output: TextOutput,
    outputLooper: Looper,
    extensionRendererMode: Int,
    out: ArrayList<Renderer>,
  ) {
    val first = out.size
    super.buildTextRenderers(context, output, outputLooper, extensionRendererMode, out)
    for (i in first until out.size) out[i] = DelayedTextRenderer(out[i])
  }
}

@OptIn(UnstableApi::class)
private class DelayedTextRenderer(renderer: Renderer) : ForwardingRenderer(renderer) {
  override fun render(positionUs: Long, elapsedRealtimeUs: Long) {
    // The audio delay moves the video ahead of the clock, and subtitles follow the video.
    super.render((positionUs + PlayerOptions.audioDelayUs - PlayerOptions.subtitleDelayUs).coerceAtLeast(0), elapsedRealtimeUs)
  }
}
