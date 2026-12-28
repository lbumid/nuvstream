package expo.modules.nuvstream.player

import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.pow

internal enum class NightMode { OFF, LIGHT, MEDIUM, STRONG }

internal fun audioAmplificationGain(db: Int): Double = 10.0.pow(db.coerceIn(0, 10) / 20.0)

/** The player screen's settings, as TypeScript sends them. */
class PlayerOptionsRecord : Record {
  @Field val gainDb: Int = 0
  @Field val nightMode: String = "off"
  @Field val audioDelayMs: Int = 0
  @Field val subtitleDelayMs: Int = 0
  /** 0 keeps the layout of the audio track. */
  @Field val channels: Int = 0
  /** Draw styled subtitles with libass. Read when a player is created. */
  @Field val styledSubtitles: Boolean = false
  @Field val styledSubtitleScale: Float = 1f
  /** TypeScript draws the text of subtitles inside the video, so the player's own view stays hidden. */
  @Field val drawsCues: Boolean = false
  /** Seconds of video MPV reads ahead. */
  @Field val bufferSeconds: Int = 20
}

/** One player plays at a time, so its options apply to the whole app. Read on the playback and audio threads. */
internal object PlayerOptions {
  @Volatile var current = PlayerOptionsRecord()
    private set
  @Volatile var nightMode = NightMode.OFF
    private set
  @Volatile var errorCode = 0
  /** ClearKey keys by video address, as `kid:key,kid:key` in hex. */
  val clearKeys = ConcurrentHashMap<String, String>()

  val audioDelayUs get() = current.audioDelayMs * 1000L
  val subtitleDelayUs get() = current.subtitleDelayMs * 1000L

  fun set(options: PlayerOptionsRecord) {
    nightMode = NightMode.entries.firstOrNull { it.name.equals(options.nightMode, ignoreCase = true) } ?: NightMode.OFF
    current = options
  }
}
