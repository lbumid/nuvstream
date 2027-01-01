package expo.modules.nuvstream

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Looper
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.lagradost.cloudstream3.CommonActivity
import com.lagradost.cloudstream3.AnimeLoadResponse
import com.lagradost.cloudstream3.AnimeSearchResponse
import com.lagradost.cloudstream3.DubStatus
import com.lagradost.cloudstream3.Episode
import com.lagradost.cloudstream3.HomePageList
import com.lagradost.cloudstream3.LiveStreamLoadResponse
import com.lagradost.cloudstream3.LoadResponse
import com.lagradost.cloudstream3.MainAPI
import com.lagradost.cloudstream3.MainPageData
import com.lagradost.cloudstream3.MainPageRequest
import com.lagradost.cloudstream3.MovieLoadResponse
import com.lagradost.cloudstream3.MovieSearchResponse
import com.lagradost.cloudstream3.SearchResponse
import com.lagradost.cloudstream3.SubtitleFile
import com.lagradost.cloudstream3.TorrentLoadResponse
import com.lagradost.cloudstream3.TvSeriesLoadResponse
import com.lagradost.cloudstream3.TvSeriesSearchResponse
import com.lagradost.cloudstream3.utils.DrmExtractorLink
import com.lagradost.cloudstream3.utils.ExtractorLink
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.nuvstream.player.AudioOutput
import expo.modules.nuvstream.player.ExoPlayerHook
import expo.modules.nuvstream.player.MpvPlayer
import expo.modules.nuvstream.player.MpvSource
import expo.modules.nuvstream.player.MpvView
import expo.modules.nuvstream.player.PlayerOptions
import expo.modules.nuvstream.player.PlayerOptionsRecord
import expo.modules.video.VideoPlayerHooks
import expo.modules.video.VideoRequestInterceptors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import nuvstream.nuvio.NuvioRuntime
import okhttp3.OkHttp
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.roundToInt

/**
 * Thin native runtime bridge. Only holds operations TypeScript cannot perform:
 * - Running/test-loading CloudStream (.cs3) via PathClassLoader
 * - Running/test-loading Nuvio JS plugins via QuickJS
 * - Marking plugin files read-only inside app-private storage (Android 14+ DEX rule)
 * - Giving extensions' network interceptors to the video player
 * - Sound, subtitle and decryption features of the video player, and the MPV player
 * - Keeping the app alive while downloads run
 * - Opening Android's installer for app updates
 * - Recording uncaught native/Kotlin crashes for safe mode (2 crashes within 60s)
 */
class EngineModule : Module() {
  private val audioOutput by lazy {
    AudioOutput(appContext.reactContext ?: throw Exceptions.ReactContextLost()) { sendEvent("onAudioOutputChange", mapOf("output" to it)) }
  }

  /** Passes the download notifications' buttons on to TypeScript, which runs the downloads. */
  private val downloadActions = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      val id = intent.getStringExtra(DownloadNotifications.EXTRA_ID) ?: return
      val action = intent.getStringExtra(DownloadNotifications.EXTRA_ACTION) ?: return
      sendEvent("onDownloadAction", mapOf("id" to id, "action" to action))
    }
  }

  override fun definition() = ModuleDefinition {
    Name("NuvstreamEngine")

    Events("onDownloadAction", "onAudioOutputChange")

    OnCreate {
      installCrashHandler()
      VideoPlayerHooks.factory = ::ExoPlayerHook
      appContext.reactContext?.let {
        ContextCompat.registerReceiver(
          it,
          downloadActions,
          IntentFilter(DownloadNotifications.ACTION),
          ContextCompat.RECEIVER_NOT_EXPORTED,
        )
      }
    }

    OnActivityEntersBackground { MpvPlayer.pauseActive() }

    OnStartObserving("onAudioOutputChange") { audioOutput.start() }
    OnStopObserving("onAudioOutputChange") { audioOutput.stop() }

    Function("getAudioOutput") { audioOutput.key() }

    Function("setPlayerOptions") { options: PlayerOptionsRecord ->
      PlayerOptions.set(options)
      ExoPlayerHook.optionsChanged()
      MpvPlayer.optionsChanged()
    }

    Function("setClearKeys") { url: String, keys: String? ->
      if (keys == null) PlayerOptions.clearKeys.remove(url) else PlayerOptions.clearKeys[url] = keys
      Unit
    }

    Function("getPlayerErrorCode") { PlayerOptions.errorCode }

    Function("getEmbeddedCueTimes") { ExoPlayerHook.cueTimes() }

    Function("setStyledSubtitle") { text: String? -> ExoPlayerHook.setStyledSubtitle(text) }

    Class(MpvPlayer::class) {
      Constructor { MpvPlayer(appContext.reactContext ?: throw Exceptions.ReactContextLost(), appContext) }

      Property("status") { player: MpvPlayer -> player.status }
      Property("playing") { player: MpvPlayer -> player.playing }
      Property("duration") { player: MpvPlayer -> player.duration }
      Property("bufferedPosition") { player: MpvPlayer -> player.buffered }
      Property("videoTrack") { player: MpvPlayer -> player.videoTrack }
      Property("availableAudioTracks") { player: MpvPlayer -> player.audioTracks }
      Property("availableSubtitleTracks") { player: MpvPlayer -> player.subtitleTracks }
      Property("currentTime")
        .get { player: MpvPlayer -> player.position }
        .set { player: MpvPlayer, seconds: Double -> player.seekTo(seconds) }
      Property("playbackRate")
        .get { player: MpvPlayer -> player.rate }
        .set { player: MpvPlayer, rate: Double -> player.setRate(rate) }
      Property("audioTrack")
        .get { player: MpvPlayer -> player.audioTrack }
        .set { player: MpvPlayer, track: Map<String, Any?>? -> player.selectAudio(track?.get("id") as? String) }
      Property("subtitleTrack")
        .get { player: MpvPlayer -> player.subtitleTrack }
        .set { player: MpvPlayer, track: Map<String, Any?>? -> player.selectSubtitle(track?.get("id") as? String) }

      Function("load") { player: MpvPlayer, source: MpvSource? -> player.load(source) }
      Function("play") { player: MpvPlayer -> player.play() }
      Function("pause") { player: MpvPlayer -> player.pause() }
      Function("seekBy") { player: MpvPlayer, seconds: Double -> player.seekTo(player.position + seconds) }
      Function("setStyledSubtitle") { player: MpvPlayer, text: String? -> player.setStyledSubtitle(text) }
    }

    View(MpvView::class) {
      Prop("player") { view: MpvView, player: MpvPlayer? -> view.player = player }
      Prop("contentFit") { view: MpvView, fit: String -> view.fit = fit }
    }

    OnDestroy {
      VideoPlayerHooks.factory = null
      appContext.reactContext?.let {
        runCatching { it.unregisterReceiver(downloadActions) }
        DownloadNotifications.dismissAll(it)
      }
    }

    Function("showDownloadNotification") { id: String, title: String, text: String, progress: Int, state: String ->
      DownloadNotifications.show(
        appContext.reactContext ?: throw Exceptions.ReactContextLost(), id, title, text, progress, state,
      )
    }

    Function("dismissDownloadNotification") { id: String ->
      DownloadNotifications.dismiss(appContext.reactContext ?: throw Exceptions.ReactContextLost(), id)
    }

    Function("dismissDownloadNotifications") {
      DownloadNotifications.dismissAll(appContext.reactContext ?: throw Exceptions.ReactContextLost())
    }

    AsyncFunction("getNuvioStreams") Coroutine
      { code: String, tmdbId: String, mediaType: String, season: Int?, episode: Int?, settingsJson: String, host: Map<String, String> ->
        NuvioRuntime().getStreams(
          code = code,
          tmdbId = tmdbId,
          mediaType = mediaType,
          season = season,
          episode = episode,
          settingsJson = settingsJson,
          scraperId = host["scraperId"].orEmpty(),
          tmdbApiKey = host["tmdbApiKey"].orEmpty(),
        )
      }

    AsyncFunction("testLoadNuvio") Coroutine { code: String ->
      NuvioRuntime(timeoutMs = TEST_TIMEOUT_MS).testLoad(code)
    }

    AsyncFunction("getNuvioSettings") Coroutine { code: String ->
      NuvioRuntime(timeoutMs = TEST_TIMEOUT_MS).getSettingsLayout(code)
    }

    AsyncFunction("saveToDownloads") Coroutine { tracks: List<List<Map<String, Any?>>>, fileName: String, mimeType: String ->
      withContext(Dispatchers.IO) {
        val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
        val parts = tracks.map { track -> track.map(::toExportPart) }
        PublicDownloads.save(context, parts, fileName.replace(Regex("[\\\\/:*?\"<>|]"), "_"), mimeType)
      }
    }

    AsyncFunction("testLoadCloudstream") Coroutine { pathOrUri: String ->
      withContext(Dispatchers.IO) {
        withTimeout(TEST_TIMEOUT_MS) {
          val file = resolvePrivateFile(pathOrUri)
          check(file.exists()) { "Plugin file does not exist: ${file.name}" }
          Cs3PluginLoader.unload(file)
          // A test leaves nothing registered, as the file may be a temporary one.
          try {
            describeProviders(loadApis(pathOrUri))
          } finally {
            Cs3PluginLoader.unload(file)
          }
        }
      }
    }

    AsyncFunction("cloudstreamProviders") Coroutine { pathOrUri: String ->
      withContext(Dispatchers.IO) { withTimeout(TEST_TIMEOUT_MS) { describeProviders(loadApis(pathOrUri)) } }
    }

    AsyncFunction("unloadCloudstream") Coroutine { pathOrUri: String ->
      withContext(Dispatchers.IO) { Cs3PluginLoader.unload(resolvePrivateFile(pathOrUri)) }
    }

    AsyncFunction("cloudstreamHome") Coroutine { pathOrUri: String, page: Int, provider: String? ->
      withContext(Dispatchers.IO) {
        withTimeout(BROWSE_TIMEOUT_MS) {
          val api = loadApi(pathOrUri, provider)
          val sections = JSONArray()
          for (list in loadHomeSections(api, page)) {
            sections.put(
              JSONObject()
                .put("name", list.name)
                .put("items", serializeSearchResponses(list.list)),
            )
          }
          JSONObject()
            .put("provider", api.name)
            .put("hasDownloadSupport", api.hasDownloadSupport)
            .put("sections", sections)
            .toString()
        }
      }
    }

    AsyncFunction("cloudstreamSearch") Coroutine { pathOrUri: String, query: String, page: Int, provider: String? ->
      withContext(Dispatchers.IO) {
        withTimeout(BROWSE_TIMEOUT_MS) {
          val api = loadApi(pathOrUri, provider)
          val items = api.search(query, page)?.items.orEmpty()
          JSONObject()
            .put("provider", api.name)
            .put("hasDownloadSupport", api.hasDownloadSupport)
            .put("items", serializeSearchResponses(items))
            .toString()
        }
      }
    }

    AsyncFunction("cloudstreamLoad") Coroutine { pathOrUri: String, url: String, provider: String? ->
      withContext(Dispatchers.IO) {
        withTimeout(BROWSE_TIMEOUT_MS) {
          val api = loadApi(pathOrUri, provider)
          val response = api.load(url) ?: error("Provider returned no details")
          serializePage(api, response).toString()
        }
      }
    }

    AsyncFunction("cloudstreamLoadLinks") Coroutine { pathOrUri: String, data: String, provider: String? ->
      withContext(Dispatchers.IO) {
        withTimeout(LOAD_LINKS_TIMEOUT_MS) {
          val api = loadApi(pathOrUri, provider)
          val links = CopyOnWriteArrayList<ExtractorLink>()
          val subtitles = CopyOnWriteArrayList<SubtitleFile>()
          collectLinks(api, data, links, subtitles)

          val linkArray = JSONArray()
          for (link in links) {
            val headers = JSONObject()
            link.headers.forEach { (k, v) -> headers.put(k, v) }
            if (link.referer.isNotBlank() && !headers.has("Referer")) {
              headers.put("Referer", link.referer)
            }
            linkArray.put(
              JSONObject()
                .put("name", link.name)
                .put("source", link.source)
                .put("url", link.url)
                .put("quality", link.quality)
                .put("type", link.type.name)
                .put("headers", headers)
                .put("drm", link is DrmExtractorLink)
                .put("kid", (link as? DrmExtractorLink)?.kid)
                .put("key", (link as? DrmExtractorLink)?.key),
            )
          }

          rememberVideoInterceptors(api, links)

          val subArray = JSONArray()
          for (sub in subtitles) {
            val subHeaders = JSONObject()
            sub.headers?.forEach { (k, v) -> subHeaders.put(k, v) }
            subArray.put(
              JSONObject()
                .put("url", sub.url)
                .put("language", sub.lang)
                .put("headers", subHeaders),
            )
          }

          JSONObject()
            .put("provider", api.name)
            .put("hasDownloadSupport", api.hasDownloadSupport)
            .put("links", linkArray)
            .put("subtitles", subArray)
            .toString()
        }
      }
    }

    AsyncFunction("torrentStart") Coroutine { magnet: String, fileIndex: Int?, fileName: String?, options: Map<String, Any?> ->
      withContext(Dispatchers.IO) {
        check(magnet.startsWith("magnet:?")) { "Not a magnet link" }
        val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
        TorrentEngine.start(context, magnet, fileIndex, fileName, toTorrentSettings(options))
      }
    }

    AsyncFunction("torrentStats") Coroutine { ->
      TorrentEngine.stats()
    }

    AsyncFunction("torrentShutdown") Coroutine { ->
      withContext(Dispatchers.IO) { TorrentEngine.shutdown() }
    }

    AsyncFunction("torrentClearCache") Coroutine { options: Map<String, Any?> ->
      withContext(Dispatchers.IO) {
        val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
        TorrentEngine.clearCache(context, toTorrentSettings(options))
      }
    }

    // The player's volume swipe changes the phone's media volume, as NuvioMobile does.
    Function("getMediaVolume") {
      val audio = audioManager()
      audio.getStreamVolume(AudioManager.STREAM_MUSIC).toDouble() / audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
    }

    Function("getMediaVolumeSteps") { audioManager().getStreamMaxVolume(AudioManager.STREAM_MUSIC) }

    Function("setMediaVolume") { level: Double ->
      val audio = audioManager()
      val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
      audio.setStreamVolume(AudioManager.STREAM_MUSIC, (level.coerceIn(0.0, 1.0) * max).roundToInt(), 0)
    }

    // Hands the stream to another player app, with its headers in the form MX Player and others read.
    AsyncFunction("openExternalPlayer") { url: String, title: String, headers: Map<String, String> ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val intent = Intent(Intent.ACTION_VIEW)
        .setDataAndType(Uri.parse(url), "video/*")
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        .putExtra("title", title)
        .putExtra("headers", headers.flatMap { listOf(it.key, it.value) }.toTypedArray())
      context.startActivity(intent)
    }

    AsyncFunction("startDownloadService") { title: String ->
      DownloadService.start(appContext.reactContext ?: throw Exceptions.ReactContextLost(), title)
    }

    AsyncFunction("stopDownloadService") {
      DownloadService.stop(appContext.reactContext ?: throw Exceptions.ReactContextLost())
    }

    Function("getSupportedAbis") { Build.SUPPORTED_ABIS.toList() }

    // Android asks for permission to install unknown apps itself, and checks the signature.
    AsyncFunction("installApk") { pathOrUri: String ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val file = resolvePrivateFile(pathOrUri)
      check(file.exists()) { "The downloaded update is missing" }
      val uri = FileProvider.getUriForFile(context, "${context.packageName}.FileSystemFileProvider", file)
      context.startActivity(
        Intent(Intent.ACTION_VIEW)
          .setDataAndType(uri, "application/vnd.android.package-archive")
          .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK),
      )
    }

    AsyncFunction("setFileReadOnly") { pathOrUri: String ->
      val file = resolvePrivateFile(pathOrUri)
      check(file.exists()) { "File does not exist: ${file.name}" }
      check(file.setReadOnly()) { "Could not mark ${file.name} read-only" }
      true
    }

    AsyncFunction("getSafeModeState") {
      val state = pruneExpiredCrashes(readCrashState(), System.currentTimeMillis())
      writeCrashState(state)
      state.toMap()
    }

    AsyncFunction("exitSafeMode") {
      val cleared = CrashState(active = false, crashTimestamps = emptyList(), triggeredAt = null)
      writeCrashState(cleared)
      cleared.toMap()
    }

    // Phase 0 check.
    AsyncFunction("probeCloudstream") Coroutine { url: String, sha256: String, query: String ->
      withContext(Dispatchers.IO) { withTimeout(90_000) { probe(url, sha256, query) } }
    }
  }

  private fun pluginContext(): Context {
    CommonActivity.activity = appContext.currentActivity
    return appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()
  }

  private fun loadApis(pathOrUri: String): List<MainAPI> {
    val file = resolvePrivateFile(pathOrUri)
    check(file.exists()) { "Plugin file does not exist: ${file.name}" }
    val apis = Cs3PluginLoader.load(file, pluginContext())
    check(apis.isNotEmpty()) { "Extension registered no CloudStream providers" }
    return apis
  }

  /** The named provider of the extension, or its first when no name is given. */
  private fun loadApi(pathOrUri: String, provider: String?): MainAPI {
    val apis = loadApis(pathOrUri)
    if (provider.isNullOrBlank()) return apis.first()
    return apis.firstOrNull { it.name == provider } ?: error("Provider not found: $provider")
  }

  /** One section that fails or is too slow is left out, unless none of them load. */
  private suspend fun loadHomeSections(api: MainAPI, page: Int): List<HomePageList> = coroutineScope {
    suspend fun load(section: MainPageData): Result<List<HomePageList>> = try {
      val request = MainPageRequest(name = section.name, data = section.data, horizontalImages = section.horizontalImages)
      Result.success(withTimeout(HOME_SECTION_TIMEOUT_MS) { api.getMainPage(page, request)?.items.orEmpty() })
    } catch (e: TimeoutCancellationException) {
      Result.failure(e)
    } catch (e: CancellationException) {
      throw e
    } catch (e: Throwable) {
      Result.failure(e)
    }

    val results = if (api.sequentialMainPage) {
      api.mainPage.mapIndexed { index, section ->
        if (index > 0) delay(api.sequentialMainPageDelay)
        load(section)
      }
    } else {
      api.mainPage.map { async { load(it) } }.awaitAll()
    }
    if (results.isNotEmpty() && results.all { it.isFailure }) results.first().getOrThrow()
    results.flatMap { it.getOrDefault(emptyList()) }
  }

  /**
   * Some extensions ask dozens of sites, and a few of those are always slow or broken.
   * What was found by then is kept, so it only fails when there is nothing at all.
   */
  private suspend fun collectLinks(
    api: MainAPI,
    data: String,
    links: MutableList<ExtractorLink>,
    subtitles: MutableList<SubtitleFile>,
  ) {
    try {
      withTimeout(COLLECT_LINKS_TIMEOUT_MS) { api.loadLinks(data, false, { subtitles.add(it) }, { links.add(it) }) }
    } catch (e: TimeoutCancellationException) {
      if (links.isEmpty()) throw e
    } catch (e: CancellationException) {
      throw e
    } catch (e: Throwable) {
      if (links.isEmpty()) throw e
    }
  }

  private fun describeProviders(apis: List<MainAPI>): String = JSONArray(
    apis.distinctBy { it.name }.map { api ->
      JSONObject()
        .put("name", api.name)
        .put("lang", api.lang)
        .put("types", JSONArray(api.supportedTypes.map { it.name }))
        .put("hasMainPage", api.hasMainPage)
    },
  ).toString()

  /** PL-5: lets the player use the extension's own interceptor for each link, as CloudStream does. */
  private fun rememberVideoInterceptors(api: MainAPI, links: List<ExtractorLink>) {
    for (link in links) {
      // Only the provider that produced the link, so that extensions with the same names do not mix.
      val interceptor = if (link.source == api.name) runCatching { api.getVideoInterceptor(link) }.getOrNull() else null
      VideoRequestInterceptors.set(link.url.trim(), interceptor)
    }
  }

  private fun serializePage(api: MainAPI, response: LoadResponse): JSONObject {
    var dataUrl: String? = null
    val episodes = JSONArray()
    when (response) {
      is MovieLoadResponse -> dataUrl = response.dataUrl
      is LiveStreamLoadResponse -> dataUrl = response.dataUrl
      is TorrentLoadResponse -> dataUrl = response.torrent ?: response.magnet
      is TvSeriesLoadResponse -> response.episodes.forEach { episodes.put(serializeEpisode(it, it.episode, null)) }
      // Sorted so that the order is the same on every load: unmarked, subbed, dubbed.
      is AnimeLoadResponse -> response.episodes.entries.sortedBy { it.key.id }.forEach { (status, list) ->
        val dub = when (status) {
          DubStatus.Subbed -> "subbed"
          DubStatus.Dubbed -> "dubbed"
          DubStatus.None -> null
        }
        // CloudStream numbers an anime episode without a number by its place in the list.
        list.forEachIndexed { index, ep -> episodes.put(serializeEpisode(ep, ep.episode ?: (index + 1), dub)) }
      }
      else -> dataUrl = response.url
    }
    return JSONObject()
      .put("provider", api.name)
      .put("hasDownloadSupport", api.hasDownloadSupport)
      .put("name", response.name)
      .put("url", response.url)
      .put("posterUrl", response.posterUrl ?: JSONObject.NULL)
      .put("plot", response.plot ?: JSONObject.NULL)
      .put("year", response.year ?: JSONObject.NULL)
      .put("type", response.type.name)
      .put("dataUrl", dataUrl ?: JSONObject.NULL)
      .put("episodes", episodes)
  }

  private fun serializeEpisode(ep: Episode, number: Int?, dub: String?): JSONObject = JSONObject()
    .put("name", ep.name ?: JSONObject.NULL)
    .put("season", ep.season ?: JSONObject.NULL)
    .put("episode", number ?: JSONObject.NULL)
    .put("data", ep.data)
    .put("posterUrl", ep.posterUrl ?: JSONObject.NULL)
    .put("description", ep.description ?: JSONObject.NULL)
    .put("dub", dub ?: JSONObject.NULL)

  private fun yearOf(item: SearchResponse): Int? = when (item) {
    is MovieSearchResponse -> item.year
    is TvSeriesSearchResponse -> item.year
    is AnimeSearchResponse -> item.year
    else -> null
  }

  private fun serializeSearchResponses(items: List<SearchResponse>): JSONArray {
    val arr = JSONArray()
    for (item in items) {
      arr.put(
        JSONObject()
          .put("name", item.name)
          .put("url", item.url)
          .put("apiName", item.apiName)
          .put("type", item.type?.name ?: JSONObject.NULL)
          .put("posterUrl", item.posterUrl ?: JSONObject.NULL)
          .put("year", yearOf(item) ?: JSONObject.NULL),
      )
    }
    return arr
  }

  private fun toTorrentSettings(options: Map<String, Any?>) = TorrentEngine.Settings(
    options["profile"] as String,
    options["cache"] as String,
    (options["uploadLimit"] as Number).toLong()
  )

  private fun audioManager(): AudioManager =
    (appContext.reactContext ?: throw Exceptions.ReactContextLost()).getSystemService(AudioManager::class.java)

  private fun toExportPart(part: Map<String, Any?>): Part {
    val file = resolvePrivateFile(part["path"] as String)
    check(file.isFile) { "Missing downloaded file: ${file.name}" }
    val key = (part["key"] as String?)?.let {
      if (it.startsWith("data:")) PublicDownloads.keyBytes(it) else resolvePrivateFile(it).readBytes()
    }
    val iv = (part["iv"] as String?)?.chunked(2)?.map { it.toInt(16).toByte() }?.toByteArray()
    return Part(file, (part["offset"] as Number?)?.toLong(), (part["length"] as Number?)?.toLong(), key, iv)
  }

  private fun resolvePrivateFile(pathOrUri: String): File {
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    val rawPath = if (pathOrUri.startsWith("file://")) {
      Uri.parse(pathOrUri).path ?: throw IllegalArgumentException("Invalid file URI: $pathOrUri")
    } else {
      pathOrUri
    }
    val file = File(rawPath).canonicalFile
    val allowedRoots = listOf(context.filesDir, context.cacheDir, context.codeCacheDir)
      .map { it.canonicalFile.path + File.separator }
    check(allowedRoots.any { file.path.startsWith(it) }) {
      "Refusing to access path outside app-private storage"
    }
    return file
  }

  private fun safeModeFile(): File {
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    return File(context.filesDir, "safe-mode.json")
  }

  private fun installCrashHandler() {
    if (!crashHandlerInstalled.compareAndSet(false, true)) return
    PluginGuard.guardMainThread()
    val previous = Thread.getDefaultUncaughtExceptionHandler()
    Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
      // A thread an extension started can end on its own; the app carries on.
      if (thread !== Looper.getMainLooper().thread && PluginGuard.fromExtension(throwable)) {
        PluginGuard.report(throwable)
        return@setDefaultUncaughtExceptionHandler
      }
      runCatching { recordCrash(System.currentTimeMillis()) }
      previous?.uncaughtException(thread, throwable)
    }
  }

  private fun recordCrash(nowMs: Long) {
    val current = readCrashState()
    val recent = (current.crashTimestamps + nowMs).filter { nowMs - it in 0..CRASH_WINDOW_MS }
    val active = current.active || recent.size >= CRASH_THRESHOLD
    writeCrashState(
      CrashState(
        active = active,
        crashTimestamps = recent,
        triggeredAt = if (active) (current.triggeredAt ?: nowMs) else null,
      ),
    )
  }

  private fun pruneExpiredCrashes(state: CrashState, nowMs: Long): CrashState =
    state.copy(crashTimestamps = state.crashTimestamps.filter { nowMs - it in 0..CRASH_WINDOW_MS })

  private fun readCrashState(): CrashState = runCatching {
    val file = safeModeFile()
    if (!file.exists()) return CrashState()
    val obj = JSONObject(file.readText(Charsets.UTF_8))
    val arr = obj.optJSONArray("crashTimestamps") ?: JSONArray()
    val timestamps = (0 until arr.length()).map { arr.getLong(it) }
    CrashState(
      active = obj.optBoolean("active", false),
      crashTimestamps = timestamps,
      triggeredAt = if (obj.has("triggeredAt") && !obj.isNull("triggeredAt")) obj.getLong("triggeredAt") else null,
    )
  }.getOrDefault(CrashState())

  private fun writeCrashState(state: CrashState) {
    val file = safeModeFile()
    val obj = JSONObject()
      .put("active", state.active)
      .put("crashTimestamps", JSONArray(state.crashTimestamps))
      .put("triggeredAt", state.triggeredAt ?: JSONObject.NULL)
    file.writeText(obj.toString(), Charsets.UTF_8)
  }

  private suspend fun probe(url: String, sha256: String, query: String): Map<String, Any?> {
    val client = OkHttpClient()
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    val file = File(context.codeCacheDir, "$sha256.cs3")
    if (!file.exists()) {
      val bytes = client.newCall(Request.Builder().url(url).build()).execute().use { it.body.bytes() }
      val actual = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
      check(actual == sha256) { "Hash mismatch: $actual" }
      file.writeBytes(bytes)
    }
    val api = Cs3PluginLoader.load(file, pluginContext()).first()
    val results = api.search(query, 1)?.items.orEmpty()
    val links = CopyOnWriteArrayList<ExtractorLink>()
    for (result in results.take(8)) {
      val details = api.load(result.url) as? MovieLoadResponse ?: continue
      api.loadLinks(details.dataUrl, false, {}, links::add)
      if (links.any(::isVideo)) break
    }
    val link = links.firstOrNull(::isVideo) ?: error("No video link in ${results.size} results")
    val request = Request.Builder().url(link.url).header("Range", "bytes=0-1023").build()
    return client.newCall(request).execute().use {
      mapOf(
        "provider" to api.name, "results" to results.size, "links" to links.size,
        "status" to it.code, "contentType" to it.header("Content-Type"), "okhttp" to OkHttp.VERSION,
      )
    }
  }

  private fun isVideo(link: ExtractorLink) =
    link.url.substringBefore('?').substringAfterLast('.').lowercase() in setOf("mp4", "mkv", "webm", "ogv", "avi")

  private data class CrashState(
    val active: Boolean = false,
    val crashTimestamps: List<Long> = emptyList(),
    val triggeredAt: Long? = null,
  ) {
    fun toMap(): Map<String, Any?> = mapOf(
      "active" to active,
      "crashTimestamps" to crashTimestamps,
      "triggeredAt" to triggeredAt,
    )
  }

  private companion object {
    const val CRASH_WINDOW_MS = 60_000L
    const val CRASH_THRESHOLD = 2
    const val TEST_TIMEOUT_MS = 30_000L
    const val BROWSE_TIMEOUT_MS = 30_000L
    const val HOME_SECTION_TIMEOUT_MS = 25_000L
    const val LOAD_LINKS_TIMEOUT_MS = 60_000L

    /** Below the limit above and the app's own, so that links found in time still arrive. */
    const val COLLECT_LINKS_TIMEOUT_MS = 45_000L
    val crashHandlerInstalled = AtomicBoolean(false)
  }
}
