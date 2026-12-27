package expo.modules.nuvstream

import android.app.ActivityManager
import android.content.Context
import com.nuvio.engine.NuvioEngine
import com.nuvio.engine.NuvioEngineConfig
import com.nuvio.engine.NuvioEventType
import com.nuvio.engine.NuvioStorageMode
import com.nuvio.engine.NuvioTorrentProfile
import com.nuvio.engine.NuvioUploadMode
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.job
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.io.File

/**
 * Streams one torrent file at a time through Nuvio Engine, which serves it on a loopback address.
 * The lifecycle follows NuvioMobile's P2pStreamingEngine (GPL-3.0).
 */
object TorrentEngine {
  data class Settings(
    val profile: String,
    val cache: String,
    /** 0 turns uploading off and a negative value removes the limit. */
    val uploadLimit: Long
  )

  private const val METADATA_TIMEOUT_MS = 90_000L
  private const val MIB = 1024L * 1024L

  private val mutex = Mutex()
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
  private var engine: NuvioEngine? = null
  private var settings: Settings? = null
  private var events: Job? = null
  private var streamId: String? = null
  private var downloadedBefore = 0L
  private val knownTorrents = mutableMapOf<String, String>()

  @Volatile private var starting: Job? = null
  @Volatile private var torrentId: String? = null
  @Volatile private var phase = "idle"
  @Volatile private var failure: String? = null

  /** Adds the magnet and returns the local address to play. */
  suspend fun start(
    context: Context,
    magnet: String,
    fileIndex: Int?,
    fileName: String?,
    wanted: Settings
  ): String {
    starting?.cancel()
    return mutex.withLock {
      starting = currentCoroutineContext().job
      var ready = false
      try {
        failure = null
        phase = "starting_engine"
        stopStream()
        val active = ensureEngine(context, wanted)
        downloadedBefore = active.stats.value.totalPayloadDownloadBytes
        phase = "fetching_metadata"
        val stream = withTimeoutOrNull(METADATA_TIMEOUT_MS) {
          val id = knownTorrents[magnet] ?: active.addMagnet(magnet).also { knownTorrents[magnet] = it }
          torrentId = id
          phase = "preparing_stream"
          active.prepareStream(torrentId = id, fileIndex = fileIndex, filenameHint = fileName)
        } ?: error("No peers answered for this torrent in time")
        streamId = stream.id
        phase = "streaming"
        ready = true
        stream.url
      } finally {
        starting = null
        // A half-added torrent would make the next attempt fail, so the engine starts afresh.
        if (!ready) withContext(NonCancellable) { close() }
      }
    }
  }

  suspend fun stats(): Map<String, Any?> {
    val active = engine
    val totals = active?.stats?.value
    val route = streamId?.let { id -> runCatching { active?.currentStreamStats(id) }.getOrNull() }
    return mapOf(
      "phase" to phase,
      "error" to failure,
      "peers" to (totals?.connectedPeers ?: 0),
      "seeds" to (totals?.connectedSeeds ?: 0),
      "downloadSpeed" to (totals?.downloadRateBytesPerSecond ?: 0L).toDouble(),
      "uploadSpeed" to (totals?.uploadRateBytesPerSecond ?: 0L).toDouble(),
      "downloadedBytes" to ((totals?.totalPayloadDownloadBytes ?: 0L) - downloadedBefore).coerceAtLeast(0L).toDouble(),
      "bufferProgress" to (route?.bufferProgress ?: 0f).toDouble()
    )
  }

  /** Stops playback and releases the engine, including one that is still connecting. */
  suspend fun shutdown() {
    starting?.cancel()
    mutex.withLock { close() }
  }

  /** Frees the disk cache and returns the bytes still in use. */
  suspend fun clearCache(context: Context, wanted: Settings): Double = mutex.withLock {
    check(streamId == null) { "The torrent cache cannot be cleared during playback" }
    val active = ensureEngine(context, wanted)
    active.reclaimDiskCache(0L)
    val remaining = active.stats.value.diskCacheUsedBytes
    close()
    remaining.toDouble()
  }

  private suspend fun stopStream() {
    val id = streamId ?: return
    streamId = null
    torrentId = null
    runCatching { engine?.stopStream(id) }
  }

  private suspend fun close() {
    val active = engine ?: return
    stopStream()
    events?.cancel()
    events = null
    engine = null
    settings = null
    torrentId = null
    phase = "idle"
    knownTorrents.clear()
    runCatching { active.shutdown() }
  }

  private suspend fun ensureEngine(context: Context, wanted: Settings): NuvioEngine {
    engine?.takeIf { settings == wanted }?.let { return it }
    close()
    val state = File(context.noBackupFilesDir, "nuvio-engine/state")
    val cache = File(context.cacheDir, "nuvio-engine")
    check(state.isDirectory || state.mkdirs()) { "Could not create the torrent state folder" }
    check(cache.isDirectory || cache.mkdirs()) { "Could not create the torrent cache folder" }
    val created = NuvioEngine.create(
      NuvioEngineConfig(
        dataDirectory = state,
        cacheDirectory = cache,
        diskCacheCapacityBytes = when (wanted.cache) {
          "2gb" -> 2048 * MIB
          "5gb" -> 5120 * MIB
          "10gb" -> 10240 * MIB
          else -> 0L
        },
        storageMode = if (wanted.cache == "memory") NuvioStorageMode.Memory else NuvioStorageMode.Disk,
        memoryStorageCapacityBytes = memoryCapacity(context),
        torrentProfile = when (wanted.profile) {
          "soft" -> NuvioTorrentProfile.Soft
          "fast" -> NuvioTorrentProfile.Fast
          else -> NuvioTorrentProfile.Balanced
        },
        uploadMode = when {
          wanted.uploadLimit == 0L -> NuvioUploadMode.Disabled
          wanted.uploadLimit < 0L -> NuvioUploadMode.Unlimited
          else -> NuvioUploadMode.Limited
        },
        uploadLimitBytesPerSecond = wanted.uploadLimit.coerceAtLeast(0L),
        streamInactivityTimeoutMilliseconds = 0
      )
    )
    engine = created
    settings = wanted
    events = scope.launch {
      created.events.collect { event ->
        if (event.type == NuvioEventType.TorrentError && event.torrentId != null && event.torrentId == torrentId) {
          failure = event.message ?: "The torrent failed"
        }
      }
    }
    return created
  }

  private fun memoryCapacity(context: Context): Long {
    val manager = context.getSystemService(ActivityManager::class.java)
    val info = ActivityManager.MemoryInfo()
    manager?.getMemoryInfo(info)
    if (manager?.isLowRamDevice != false) return 128 * MIB
    return (info.totalMem / 8).coerceIn(128 * MIB, 512 * MIB)
  }
}
