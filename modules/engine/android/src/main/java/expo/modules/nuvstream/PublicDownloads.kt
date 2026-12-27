package expo.modules.nuvstream

import android.content.ContentValues
import android.content.Context
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.media.MediaScannerConnection
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import java.io.File
import java.io.OutputStream
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import javax.crypto.Cipher
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec

/** One stretch of a downloaded file, decrypted with AES-128-CBC first when it has a key. */
class Part(
  val file: File,
  val offset: Long?,
  val length: Long?,
  val key: ByteArray?,
  val iv: ByteArray?
)

/** Turns a finished download into one file in the phone's Downloads/Nuvstream folder. */
object PublicDownloads {
  private const val FOLDER = "Nuvstream"
  private const val BUFFER = DEFAULT_BUFFER_SIZE * 8

  /** One track is joined as it is. Separate video and audio tracks are re-muxed into one MP4. */
  fun save(context: Context, tracks: List<List<Part>>, fileName: String, mimeType: String): String {
    require(tracks.isNotEmpty()) { "Nothing to save" }
    if (tracks.size == 1) {
      return publish(context, fileName, mimeType) { out -> tracks[0].forEach { write(it, out) } }
    }
    val work = File(context.cacheDir, "export-${System.nanoTime()}")
    check(work.mkdirs()) { "Could not create a working folder" }
    try {
      val joined = tracks.mapIndexed { index, parts ->
        File(work, "track$index").also { file ->
          file.outputStream().use { out -> parts.forEach { write(it, out) } }
        }
      }
      val muxed = File(work, "muxed.mp4")
      mux(joined, muxed)
      joined.forEach { it.delete() }
      return publish(context, fileName, mimeType) { out -> muxed.inputStream().use { it.copyTo(out, BUFFER) } }
    } finally {
      work.deleteRecursively()
    }
  }

  /** The key bytes of a key file or a `data:` URI. */
  fun keyBytes(dataUri: String): ByteArray = Base64.decode(dataUri.substringAfter(','), Base64.DEFAULT)

  private fun write(part: Part, out: OutputStream) {
    if (part.key == null && part.offset == null) {
      // Packed audio starts each segment with an ID3 tag, which would corrupt a joined file.
      part.file.inputStream().buffered().use { input ->
        input.mark(10)
        val head = ByteArray(10)
        val read = input.read(head)
        val tag = id3Length(head, read)
        input.reset()
        var skip = tag
        while (skip > 0) {
          val skipped = input.skip(skip)
          if (skipped <= 0) break
          skip -= skipped
        }
        input.copyTo(out, BUFFER)
      }
      return
    }
    var bytes = if (part.offset == null) {
      part.file.readBytes()
    } else {
      RandomAccessFile(part.file, "r").use { file ->
        val length = part.length ?: (file.length() - part.offset)
        ByteArray(length.toInt()).also {
          file.seek(part.offset)
          file.readFully(it)
        }
      }
    }
    if (part.key != null) {
      val cipher = Cipher.getInstance("AES/CBC/PKCS5Padding")
      cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(part.key, "AES"), IvParameterSpec(part.iv))
      bytes = cipher.doFinal(bytes)
    }
    val tag = id3Length(bytes, bytes.size).toInt().coerceAtMost(bytes.size)
    out.write(bytes, tag, bytes.size - tag)
  }

  private fun id3Length(head: ByteArray, available: Int): Long {
    if (available < 10 || head[0] != 'I'.code.toByte() || head[1] != 'D'.code.toByte() || head[2] != '3'.code.toByte()) {
      return 0
    }
    var size = 0L
    for (i in 6..9) size = (size shl 7) or (head[i].toLong() and 0x7f)
    val footer = if (head[5].toInt() and 0x10 != 0) 10 else 0
    return 10 + size + footer
  }

  /** Copies the first video and first audio track of the inputs into one MP4, without re-encoding. */
  private fun mux(inputs: List<File>, output: File) {
    val muxer = MediaMuxer(output.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
    val extractors = mutableListOf<MediaExtractor>()
    try {
      val streams = mutableListOf<Pair<MediaExtractor, Int>>()
      var bufferSize = 4 * 1024 * 1024
      inputs.forEachIndexed { index, file ->
        val extractor = MediaExtractor().also { extractors.add(it) }
        extractor.setDataSource(file.path)
        val wanted = if (index == 0) "video/" else "audio/"
        val track = (0 until extractor.trackCount).firstOrNull {
          extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith(wanted) == true
        } ?: error("Android cannot read the ${wanted.dropLast(1)} of this download")
        val format = extractor.getTrackFormat(track)
        if (format.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE)) {
          bufferSize = maxOf(bufferSize, format.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE))
        }
        extractor.selectTrack(track)
        val target = try {
          muxer.addTrack(format)
        } catch (e: Exception) {
          error("This ${format.getString(MediaFormat.KEY_MIME)} track cannot be put into an MP4 file")
        }
        streams.add(extractor to target)
      }
      muxer.start()
      val buffer = ByteBuffer.allocate(bufferSize)
      val info = MediaCodec.BufferInfo()
      // Each track starts at zero, whatever clock its own file used.
      val starts = LongArray(streams.size) { streams[it].first.sampleTime.coerceAtLeast(0) }
      while (true) {
        // The track that is furthest behind goes next, which keeps the file interleaved.
        val next = streams.indices
          .filter { streams[it].first.sampleTime >= 0 }
          .minByOrNull { streams[it].first.sampleTime - starts[it] } ?: break
        val (extractor, target) = streams[next]
        val size = extractor.readSampleData(buffer, 0)
        if (size < 0) break
        val flags = if (extractor.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC != 0) {
          MediaCodec.BUFFER_FLAG_KEY_FRAME
        } else {
          0
        }
        info.set(0, size, (extractor.sampleTime - starts[next]).coerceAtLeast(0), flags)
        muxer.writeSampleData(target, buffer, info)
        extractor.advance()
      }
      muxer.stop()
    } finally {
      extractors.forEach { it.release() }
      runCatching { muxer.release() }
    }
  }

  /** Creates the visible file and returns its path. */
  private fun publish(context: Context, fileName: String, mimeType: String, fill: (OutputStream) -> Unit): String {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return publishLegacy(context, fileName, mimeType, fill)
    val resolver = context.contentResolver
    val values = ContentValues().apply {
      put(MediaStore.Downloads.DISPLAY_NAME, fileName)
      put(MediaStore.Downloads.MIME_TYPE, mimeType)
      put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/$FOLDER")
      put(MediaStore.Downloads.IS_PENDING, 1)
    }
    val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
      ?: error("Android did not create the file")
    try {
      resolver.openOutputStream(uri)?.use(fill) ?: error("Android did not open the file")
      values.clear()
      values.put(MediaStore.Downloads.IS_PENDING, 0)
      resolver.update(uri, values, null, null)
    } catch (e: Throwable) {
      resolver.delete(uri, null, null)
      throw e
    }
    return "${Environment.DIRECTORY_DOWNLOADS}/$FOLDER/$fileName"
  }

  /** Android 9 and older write straight to shared storage, which needs the storage permission. */
  @Suppress("DEPRECATION")
  private fun publishLegacy(context: Context, fileName: String, mimeType: String, fill: (OutputStream) -> Unit): String {
    val folder = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), FOLDER)
    check(folder.isDirectory || folder.mkdirs()) { "Could not create the Downloads folder" }
    val base = fileName.substringBeforeLast('.')
    val extension = fileName.substringAfterLast('.')
    var file = File(folder, fileName)
    var copy = 1
    while (file.exists()) file = File(folder, "$base (${copy++}).$extension")
    try {
      file.outputStream().use(fill)
    } catch (e: Throwable) {
      file.delete()
      throw e
    }
    MediaScannerConnection.scanFile(context, arrayOf(file.path), arrayOf(mimeType), null)
    return "${Environment.DIRECTORY_DOWNLOADS}/$FOLDER/${file.name}"
  }
}
