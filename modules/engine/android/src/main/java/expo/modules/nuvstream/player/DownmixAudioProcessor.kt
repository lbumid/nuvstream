package expo.modules.nuvstream.player

import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.sqrt

/** Mixes surround sound down to [channels] channels. Quieter layouts pass through. A change applies to the next video. */
@OptIn(UnstableApi::class)
internal class DownmixAudioProcessor(private val channels: () -> Int) : BaseAudioProcessor() {
  private var matrix = emptyArray<FloatArray>()

  override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
    val target = channels()
    val pcm = inputAudioFormat.encoding == C.ENCODING_PCM_16BIT || inputAudioFormat.encoding == C.ENCODING_PCM_FLOAT
    if (!pcm || target <= 0 || inputAudioFormat.channelCount <= target) return AudioProcessor.AudioFormat.NOT_SET
    matrix = downmixMatrix(inputAudioFormat.channelCount, target) ?: return AudioProcessor.AudioFormat.NOT_SET
    return AudioProcessor.AudioFormat(inputAudioFormat.sampleRate, target, inputAudioFormat.encoding)
  }

  override fun queueInput(inputBuffer: ByteBuffer) {
    val isFloat = inputAudioFormat.encoding == C.ENCODING_PCM_FLOAT
    val frames = inputBuffer.remaining() / inputAudioFormat.bytesPerFrame
    if (frames == 0) return
    val output = replaceOutputBuffer(frames * outputAudioFormat.bytesPerFrame).order(ByteOrder.nativeOrder())
    inputBuffer.order(ByteOrder.nativeOrder())
    val frame = FloatArray(inputAudioFormat.channelCount)
    repeat(frames) {
      for (i in frame.indices) frame[i] = if (isFloat) inputBuffer.float else inputBuffer.short / 32768f
      for (row in matrix) {
        var sum = 0f
        for (i in frame.indices) sum += row[i] * frame[i]
        val sample = sum.coerceIn(-1f, 1f)
        if (isFloat) output.putFloat(sample) else output.putShort((sample * 32767f).toInt().toShort())
      }
    }
    output.flip()
  }
}

/** One row of input weights per output channel, for Android's channel order (L R C LFE BL BR SL SR). */
internal fun downmixMatrix(input: Int, output: Int): Array<FloatArray>? {
  val half = 1f / sqrt(2f)
  // Which speakers each layout has: 0 left, 1 right, 2 centre, 3 bass, 4 any left surround, 5 any right surround.
  val layout = when (input) {
    3 -> intArrayOf(0, 1, 2)
    4 -> intArrayOf(0, 1, 4, 5)
    5 -> intArrayOf(0, 1, 2, 4, 5)
    6 -> intArrayOf(0, 1, 2, 3, 4, 5)
    8 -> intArrayOf(0, 1, 2, 3, 4, 5, 4, 5)
    else -> return null
  }
  val rows = when (output) {
    2 -> arrayOf(
      FloatArray(input) { when (layout[it]) { 0 -> 1f; 2, 4 -> half; else -> 0f } },
      FloatArray(input) { when (layout[it]) { 1 -> 1f; 2, 5 -> half; else -> 0f } },
    )
    6 -> Array(6) { row -> FloatArray(input) { if (layout[it] == row) 1f else 0f } }
    else -> return null
  }
  // Scaled so that full volume on every speaker at once cannot clip.
  for (row in rows) {
    val total = row.sum()
    if (total > 1f) for (i in row.indices) row[i] /= total
  }
  return rows
}
