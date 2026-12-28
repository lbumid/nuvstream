package expo.modules.nuvstream.player

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.Surface
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.sharedobjects.SharedObject
import `is`.xyz.mpv.MPV
import `is`.xyz.mpv.MPVNode
import `is`.xyz.mpv.Utils
import java.io.File
import java.lang.ref.WeakReference
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.TimeUnit
import kotlin.math.abs

class MpvSource : Record {
  @Field val url: String = ""
  @Field val headers: Map<String, String> = emptyMap()
  @Field val start: Double = 0.0
}

/**
 * Plays a video with MPV. It has the properties and events of expo-video's player that the player screen
 * uses, so the screen works with either. Everything that touches MPV runs on one thread of its own;
 * TypeScript reads the values last seen.
 */
class MpvPlayer(context: Context, appContext: AppContext) : SharedObject(appContext) {
  private val context = context.applicationContext
  private val main = Handler(Looper.getMainLooper())
  private val thread = Executors.newSingleThreadExecutor { Thread(it, "NuvstreamMpv").apply { isDaemon = true } }
  @Volatile private var released = false

  // Only used on the MPV thread.
  private var mpv: MPV? = null
  private var surface: Surface? = null
  private var source: MpvSource? = null
  /** Set until there is a surface to play [source] on. */
  private var openLater = false
  private var subtitleFile: File? = null
  /** A subtitle file waiting for its video to load. */
  private var subtitleLater: String? = null
  /** How MPV draws the subtitle inside the video that is showing, or null when TypeScript does. */
  private var drawnByMpv = false

  @Volatile private var fileLoaded = false
  @Volatile private var started = false
  @Volatile private var paused = true
  @Volatile private var waiting = false
  @Volatile private var seeking = false
  @Volatile private var ended = false
  @Volatile private var failure: String? = null
  /** Where the next file starts, once a position was set before it loaded. */
  @Volatile private var startAt = 0.0
  @Volatile private var lastTimeEvent = 0L

  @Volatile var status = "idle"
    private set
  @Volatile var playing = false
    private set
  @Volatile var position = 0.0
    private set
  @Volatile var duration = 0.0
    private set
  @Volatile var buffered = 0.0
    private set
  @Volatile var rate = 1.0
    private set
  @Volatile var audioTracks: List<Map<String, Any?>> = emptyList()
    private set
  @Volatile var subtitleTracks: List<Map<String, Any?>> = emptyList()
    private set
  @Volatile var audioTrack: Map<String, Any?>? = null
    private set
  @Volatile var subtitleTrack: Map<String, Any?>? = null
    private set
  @Volatile var videoTrack: Map<String, Any?>? = null
    private set

  /** Told on the main thread when the screen has to stay on. */
  var onPlayingChanged: ((Boolean) -> Unit)? = null

  private val focus = PlayerAudioFocus(this.context, playWhenReady = { !paused }, pause = ::pause, resume = ::play)

  override val releasesAfterPendingViewUpdates = true

  init {
    active = WeakReference(this)
  }

  // Everything below up to the next heading can be called from any thread.

  fun load(next: MpvSource?) = onMpv {
    source = next
    startAt = next?.start ?: 0.0
    fileLoaded = false
    started = false
    ended = false
    failure = null
    position = 0.0
    duration = 0.0
    buffered = 0.0
    drawnByMpv = false
    audioTrack = null
    subtitleTrack = null
    videoTrack = null
    subtitleFile?.delete()
    subtitleFile = null
    subtitleLater = null
    setTracks(emptyList(), emptyList())
    openLater = next != null && surface == null
    if (next == null) it.command("stop") else if (surface != null) open(next)
    refresh()
  }

  fun play() {
    paused = false
    main.post(focus::request)
    onMpv {
      // MPV stays on the last frame at the end.
      if (ended) it.command("seek", "0", "absolute")
      it.setPropertyBoolean("pause", false)
      refresh()
    }
  }

  fun pause() {
    paused = true
    onMpv {
      it.setPropertyBoolean("pause", true)
      refresh()
    }
  }

  fun seekTo(seconds: Double) {
    val target = seconds.coerceAtLeast(0.0)
    position = target
    if (!fileLoaded) {
      startAt = target
      return
    }
    onMpv { it.command("seek", target.toString(), "absolute") }
  }

  fun setRate(value: Double) {
    rate = value
    onMpv { it.setPropertyDouble("speed", value) }
  }

  fun selectAudio(id: String?) = onMpv { it.setPropertyString("aid", id ?: "auto") }

  fun selectSubtitle(id: String?) = onMpv { it.setPropertyString("sid", id ?: "no") }

  /** Shows a styled subtitle file, or removes it. */
  fun setStyledSubtitle(text: String?) = onMpv {
    if (fileLoaded) showSubtitleFile(text) else subtitleLater = text
  }

  private fun showSubtitleFile(text: String?) {
    val mpv = mpv ?: return
    subtitleFile?.let { old ->
      trackNodes().firstOrNull { it.text("external-filename") == old.path }?.id()?.let { mpv.command("sub-remove", it) }
      old.delete()
    }
    subtitleFile = null
    if (text != null) {
      // A new name each time, because MPV keeps files it has already read.
      val file = File(context.cacheDir, "mpv-subtitle-${SystemClock.elapsedRealtime()}.ass")
      file.writeText(text)
      subtitleFile = file
      mpv.command("sub-add", file.path, "select")
    }
  }

  fun setFit(fit: String) = onMpv {
    it.setPropertyBoolean("keepaspect", fit != "fill")
    it.setPropertyDouble("panscan", if (fit == "cover") 1.0 else 0.0)
  }

  fun attach(next: Surface, width: Int, height: Int) = onMpv {
    surface = next
    it.attachSurface(next)
    it.setPropertyString("android-surface-size", "${width}x$height")
    it.setOptionString("force-window", "yes")
    it.setPropertyString("vo", VIDEO_OUTPUT)
    if (openLater) source?.let(::open)
  }

  fun resize(width: Int, height: Int) = onMpv { it.setPropertyString("android-surface-size", "${width}x$height") }

  /** Returns once MPV has let go of the surface, which Android destroys right afterwards. */
  fun detach() {
    val done = CountDownLatch(1)
    val queued = post {
      try {
        dropSurface()
      } finally {
        done.countDown()
      }
    }
    if (queued) done.await(DETACH_TIMEOUT_MS, TimeUnit.MILLISECONDS)
  }

  override fun sharedObjectDidRelease() {
    super.sharedObjectDidRelease()
    if (released) return
    released = true
    if (active?.get() === this) active = null
    main.post {
      focus.abandon()
      onPlayingChanged = null
    }
    post {
      dropSurface()
      subtitleFile?.delete()
      mpv?.close()
      mpv = null
    }
    thread.shutdown()
  }

  // MPV thread

  private fun post(block: () -> Unit): Boolean = try {
    thread.execute { runCatching(block).onFailure { android.util.Log.w(TAG, "MPV call failed", it) } }
    true
  } catch (_: RejectedExecutionException) {
    false
  }

  private fun onMpv(block: (MPV) -> Unit) {
    if (!released) post { block(mpv ?: create().also { mpv = it }) }
  }

  private fun create(): MPV {
    Utils.copyAssets(context)
    val mpv = MPV(context)
    mapOf(
      "vo" to VIDEO_OUTPUT,
      "gpu-context" to "android",
      "hwdec" to "auto-safe",
      "ao" to "audiotrack,opensles",
      "msg-level" to "all=warn",
      "tls-verify" to "yes",
      "tls-ca-file" to "${context.filesDir.path}/cacert.pem",
      "ytdl" to "no",
      "demuxer-max-bytes" to "${CACHE_BYTES}",
      "demuxer-max-back-bytes" to "${CACHE_BYTES / 2}",
      "sub-ass-override" to "no",
      "sid" to "no",
      "force-window" to "no",
      // Stay alive after a video fails, so that another can be opened.
      "idle" to "yes",
      "keep-open" to "yes",
      "input-default-bindings" to "no",
      "audio-fallback-to-null" to "yes",
    ).forEach { (name, value) -> mpv.setOptionString(name, value) }
    mpv.command("apply-profile", "fast")
    mpv.addObserver(Observer())
    OBSERVED.forEach { (name, format) -> mpv.observeProperty(name, format) }
    applyOptions(mpv)
    return mpv
  }

  private fun dropSurface() {
    if (surface == null) return
    surface = null
    mpv?.run {
      setPropertyString("vo", "null")
      setOptionString("force-window", "no")
      detachSurface()
    }
  }

  private fun open(next: MpvSource) {
    val mpv = mpv ?: return
    openLater = false
    val agent = next.headers.entries.firstOrNull { it.key.equals("User-Agent", ignoreCase = true) }?.value
    mpv.setPropertyString("user-agent", agent ?: DEFAULT_USER_AGENT)
    mpv.setPropertyString(
      "http-header-fields",
      next.headers.entries
        .filter { !it.key.equals("User-Agent", ignoreCase = true) && it.value.isNotBlank() }
        .joinToString(",") { "${it.key}: ${it.value}".replace("\\", "\\\\").replace(",", "\\,") },
    )
    mpv.setPropertyString("demuxer-lavf-o", PlayerOptions.clearKeys[next.url]?.let(::clearKeyOptions).orEmpty())
    mpv.setPropertyString("aid", "auto")
    mpv.setPropertyString("sid", "no")
    mpv.setPropertyBoolean("pause", paused)
    val uri = Uri.parse(next.url)
    val address = if (uri.scheme == "file") uri.path ?: next.url else next.url
    if (startAt > 0) mpv.command("loadfile", address, "replace", "-1", "start=+$startAt") else mpv.command("loadfile", address, "replace")
    startAt = 0.0
  }

  private fun applyOptions(mpv: MPV) {
    val options = PlayerOptions.current
    mpv.setPropertyDouble("volume-gain", options.gainDb.coerceIn(0, 10).toDouble())
    mpv.setPropertyDouble("audio-delay", options.audioDelayMs / 1000.0)
    mpv.setPropertyDouble("sub-delay", options.subtitleDelayMs / 1000.0)
    mpv.setPropertyDouble("sub-scale", options.styledSubtitleScale.toDouble())
    mpv.setPropertyString("audio-channels", when (options.channels) { 2 -> "stereo"; 6 -> "5.1,stereo"; else -> "auto-safe" })
    mpv.setPropertyDouble("demuxer-readahead-secs", options.bufferSeconds.toDouble())
    mpv.setPropertyDouble("cache-secs", options.bufferSeconds.toDouble())
    mpv.setPropertyString("af", NIGHT_FILTERS[PlayerOptions.nightMode].orEmpty())
  }

  private fun trackNodes(): List<MPVNode> = mpv?.getPropertyNode("track-list")?.asArray()?.toList().orEmpty()

  private fun readTracks() {
    val nodes = trackNodes()
    val video = nodes.firstOrNull { it.text("type") == "video" && it.flag("selected") }
    videoTrack = video?.let {
      mapOf(
        "id" to it.id(),
        "mimeType" to it.text("codec")?.let { codec -> "video/$codec" },
        "size" to mapOf("width" to it["demux-w"]?.asInt()?.toInt(), "height" to it["demux-h"]?.asInt()?.toInt()),
        "frameRate" to it["demux-fps"]?.asDouble(),
        "averageBitrate" to null,
        "peakBitrate" to null,
      )
    }
    val audio = nodes.filter { it.text("type") == "audio" }
    // Files that were added are the viewer's own, not tracks of the video.
    val subtitles = nodes.filter { it.text("type") == "sub" && !it.flag("external") }
    audioTrack = audio.firstOrNull { it.flag("selected") }?.track()
    subtitleTrack = subtitles.firstOrNull { it.flag("selected") }?.track()
    val shown = nodes.firstOrNull { it.text("type") == "sub" && it.flag("selected") }
    val codec = shown?.text("codec").orEmpty()
    drawnByMpv = !PlayerOptions.current.drawsCues || codec !in PLAIN_SUBTITLES
    mpv?.setPropertyBoolean("sub-visibility", drawnByMpv)
    if (drawnByMpv) emit("cuesChange", mapOf("text" to ""))
    setTracks(audio.map { it.track() }, subtitles.map { it.track() })
  }

  private fun setTracks(audio: List<Map<String, Any?>>, subtitles: List<Map<String, Any?>>) {
    if (audio != audioTracks) {
      val old = audioTracks
      audioTracks = audio
      emit("availableAudioTracksChange", mapOf("availableAudioTracks" to audio, "oldAvailableAudioTracks" to old))
    }
    if (subtitles != subtitleTracks) {
      val old = subtitleTracks
      subtitleTracks = subtitles
      emit("availableSubtitleTracksChange", mapOf("availableSubtitleTracks" to subtitles, "oldAvailableSubtitleTracks" to old))
    }
  }

  /** Works out the status from what MPV said last, and reports what changed. */
  private fun refresh() {
    val error = failure
    val nextStatus = when {
      error != null -> "error"
      source == null -> "idle"
      !started || waiting || (seeking && !paused) -> "loading"
      else -> "readyToPlay"
    }
    if (nextStatus != status) {
      val old = status
      status = nextStatus
      emit(
        "statusChange",
        mapOf("status" to nextStatus, "oldStatus" to old, "error" to error?.let { mapOf("message" to it) }),
      )
    }
    val nextPlaying = nextStatus == "readyToPlay" && !paused && !ended
    if (nextPlaying != playing) {
      playing = nextPlaying
      emit("playingChange", mapOf("isPlaying" to nextPlaying, "oldIsPlaying" to !nextPlaying))
      main.post { onPlayingChanged?.invoke(nextPlaying) }
    }
  }

  private fun sendTime(now: Boolean = false) {
    val time = SystemClock.elapsedRealtime()
    if (!now && time - lastTimeEvent < TIME_EVENT_MS) return
    lastTimeEvent = time
    emit(
      "timeUpdate",
      mapOf("currentTime" to position, "bufferedPosition" to buffered, "currentLiveTimestamp" to null, "currentOffsetFromLive" to null),
    )
  }

  /** Called on MPV's own event thread, so anything that reads from MPV moves to ours. */
  private inner class Observer : MPV.EventObserver {
    override fun eventProperty(property: String) {
      if (property == "sub-text") onMpv { sendCue("") }
    }

    override fun eventProperty(property: String, value: Long) = Unit

    override fun eventProperty(property: String, value: Boolean) = onMpv {
      when (property) {
        "pause" -> paused = value
        "paused-for-cache" -> waiting = value
        "seeking" -> {
          seeking = value
          if (!value) sendTime(now = true)
        }
        "eof-reached" -> if (value != ended) {
          ended = value
          if (value) emit("playToEnd")
        }
      }
      refresh()
    }

    override fun eventProperty(property: String, value: String) = onMpv { if (property == "sub-text") sendCue(value) }

    override fun eventProperty(property: String, value: Double) {
      when (property) {
        "duration" -> duration = value
        "demuxer-cache-time" -> buffered = value
        "time-pos" -> if (fileLoaded) {
          // Some streams stamp frames with 0, which would throw the position back to the start.
          if (!(value < 1 && position > 10 && !seeking)) position = value
          sendTime()
        }
      }
    }

    override fun eventProperty(property: String, value: MPVNode) = onMpv { if (property == "track-list") readTracks() }

    override fun event(eventId: Int, data: MPVNode) {
      when (eventId) {
        MPV.mpvEvent.MPV_EVENT_FILE_LOADED -> onMpv {
          fileLoaded = true
          subtitleLater?.let(::showSubtitleFile)
          subtitleLater = null
          readTracks()
          emit("sourceLoad", mapOf("duration" to duration))
        }
        MPV.mpvEvent.MPV_EVENT_PLAYBACK_RESTART -> onMpv {
          started = fileLoaded
          refresh()
        }
        MPV.mpvEvent.MPV_EVENT_END_FILE -> if (data.text("reason") == "error") onMpv {
          failure = "MPV: ${data.text("file_error") ?: "playback failed"}"
          refresh()
        }
      }
    }

    private fun sendCue(text: String) {
      if (!drawnByMpv) emit("cuesChange", mapOf("text" to text.trim()))
    }
  }

  companion object {
    private const val TAG = "NuvstreamMpv"
    private const val VIDEO_OUTPUT = "gpu"
    private const val CACHE_BYTES = 64 * 1024 * 1024
    private const val TIME_EVENT_MS = 250L
    private const val DETACH_TIMEOUT_MS = 1500L
    private const val DEFAULT_USER_AGENT =
      "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
    private val PLAIN_SUBTITLES = setOf("subrip", "srt", "webvtt", "mov_text", "text", "eia_608", "ttml")
    private val OBSERVED = mapOf(
      "pause" to MPV.mpvFormat.MPV_FORMAT_FLAG,
      "paused-for-cache" to MPV.mpvFormat.MPV_FORMAT_FLAG,
      "seeking" to MPV.mpvFormat.MPV_FORMAT_FLAG,
      "eof-reached" to MPV.mpvFormat.MPV_FORMAT_FLAG,
      "duration" to MPV.mpvFormat.MPV_FORMAT_DOUBLE,
      "time-pos" to MPV.mpvFormat.MPV_FORMAT_DOUBLE,
      "demuxer-cache-time" to MPV.mpvFormat.MPV_FORMAT_DOUBLE,
      "track-list" to MPV.mpvFormat.MPV_FORMAT_NODE,
      "sub-text" to MPV.mpvFormat.MPV_FORMAT_STRING,
    )

    /** The same strengths as [NightModeAudioProcessor], with FFmpeg's compressor and a limiter after it. */
    private val NIGHT_FILTERS = mapOf(
      NightMode.LIGHT to nightFilter(threshold = -12, ratio = 2, makeup = 6),
      NightMode.MEDIUM to nightFilter(threshold = -15, ratio = 3, makeup = 10),
      NightMode.STRONG to nightFilter(threshold = -20, ratio = 4, makeup = 15),
    )

    private fun nightFilter(threshold: Int, ratio: Int, makeup: Int) =
      "lavfi=[acompressor=threshold=${threshold}dB:ratio=$ratio:makeup=${makeup}dB:attack=5:release=300,alimiter=limit=0.89:level=0]"

    @Volatile
    private var active: WeakReference<MpvPlayer>? = null

    fun optionsChanged() {
      val player = active?.get() ?: return
      if (player.mpv != null) player.onMpv(player::applyOptions)
    }

    fun pauseActive() {
      active?.get()?.let { if (!it.paused) it.pause() }
    }

    /** FFmpeg's decryption options for keys given as `kid:key,kid:key`, as NuvioMobile builds them. */
    private fun clearKeyOptions(clearKeys: String): String {
      val pairs = clearKeys.split(',')
      val keys = pairs.joinToString(":") { it.replace(':', '=') }
      val segments = "decryption_keys=" + keys.replace("=", "\\=").replace(":", "\\:")
      fun quoted(value: String) = "%${value.length}%$value"
      val single = pairs.singleOrNull()?.substringAfter(':')?.let { ",cenc_decryption_key=$it,decryption_key=$it" }.orEmpty()
      return "cenc_decryption_keys=${quoted(keys)},decryption_keys=${quoted(keys)},seg_format_options=${quoted(segments)}$single"
    }

    private fun MPVNode.text(key: String) = this[key]?.asString()?.takeIf { it.isNotBlank() }
    private fun MPVNode.flag(key: String) = this[key]?.asBoolean() == true
    private fun MPVNode.id() = this["id"]?.asInt()?.toString().orEmpty()
    private fun MPVNode.track(): Map<String, Any?> = mapOf(
      "id" to id(),
      "language" to (text("lang") ?: "und"),
      "label" to text("title").orEmpty(),
      "name" to text("title"),
      "isDefault" to flag("default"),
      "autoSelect" to false,
    )
  }
}
