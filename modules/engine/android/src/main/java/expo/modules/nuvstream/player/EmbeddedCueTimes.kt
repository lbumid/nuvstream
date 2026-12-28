package expo.modules.nuvstream.player

import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.extractor.Extractor
import androidx.media3.extractor.ExtractorInput
import androidx.media3.extractor.ExtractorOutput
import androidx.media3.extractor.ExtractorsFactory
import androidx.media3.extractor.ForwardingTrackOutput
import androidx.media3.extractor.PositionHolder
import androidx.media3.extractor.TrackOutput
import androidx.media3.extractor.text.SubtitleParser
import java.util.TreeSet

/**
 * When the lines of the subtitles inside the video start, as far as it has been read. A subtitle file
 * from elsewhere can be lined up with them. Every text track is read, whether it is shown or not.
 */
internal class EmbeddedCueTimes {
  private val tracks = LinkedHashMap<Int, TreeSet<Long>>()

  @Synchronized
  fun add(track: Int, timeUs: Long) {
    tracks.getOrPut(track) { TreeSet() }.add(timeUs)
  }

  @Synchronized
  fun clear() = tracks.clear()

  @Synchronized
  fun seconds(): List<List<Double>> = tracks.values.map { times -> times.map { it / 1_000_000.0 } }
}

@OptIn(UnstableApi::class)
internal class CueTimingExtractorsFactory(
  private val delegate: ExtractorsFactory,
  private val times: EmbeddedCueTimes,
  private val replace: (Extractor) -> Extractor,
) : ExtractorsFactory {
  override fun setSubtitleParserFactory(factory: SubtitleParser.Factory) = apply { delegate.setSubtitleParserFactory(factory) }

  @Deprecated("Deprecated in Java")
  @Suppress("DEPRECATION")
  override fun experimentalSetTextTrackTranscodingEnabled(enabled: Boolean) =
    apply { delegate.experimentalSetTextTrackTranscodingEnabled(enabled) }

  override fun experimentalSetCodecsToParseWithinGopSampleDependencies(codecs: Int) =
    apply { delegate.experimentalSetCodecsToParseWithinGopSampleDependencies(codecs) }

  override fun createExtractors() = wrap(delegate.createExtractors())

  override fun createExtractors(uri: Uri, responseHeaders: Map<String, List<String>>) =
    wrap(delegate.createExtractors(uri, responseHeaders))

  private fun wrap(extractors: Array<Extractor>): Array<Extractor> =
    Array(extractors.size) { CueTimingExtractor(replace(extractors[it]), times) }
}

@OptIn(UnstableApi::class)
private class CueTimingExtractor(private val delegate: Extractor, private val times: EmbeddedCueTimes) : Extractor {
  override fun sniff(input: ExtractorInput) = delegate.sniff(input)
  override fun getSniffFailureDetails() = delegate.sniffFailureDetails
  override fun read(input: ExtractorInput, seekPosition: PositionHolder) = delegate.read(input, seekPosition)
  override fun seek(position: Long, timeUs: Long) = delegate.seek(position, timeUs)
  override fun release() = delegate.release()
  override fun getUnderlyingImplementation(): Extractor = delegate.underlyingImplementation

  override fun init(output: ExtractorOutput) = delegate.init(object : ExtractorOutput by output {
    override fun track(id: Int, type: Int): TrackOutput {
      val track = output.track(id, type)
      if (type != C.TRACK_TYPE_TEXT) return track
      return object : ForwardingTrackOutput(track) {
        override fun sampleMetadata(timeUs: Long, flags: Int, size: Int, offset: Int, cryptoData: TrackOutput.CryptoData?) {
          times.add(id, timeUs)
          super.sampleMetadata(timeUs, flags, size, offset, cryptoData)
        }
      }
    }
  })
}
