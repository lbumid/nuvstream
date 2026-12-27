# Nuvstream specification

Status: draft 1, 2026-12-27. The build order and tests are in [PLAN.md](PLAN.md).

## 1. Purpose

Nuvstream is one app that installs CloudStream extensions and Nuvio plugins, then uses them to browse, stream and download on Android, iOS, web and desktop.

### Not in version 1
- Bundled repositories or plugins. Users add their own.
- Torrent playback. Torrent results are shown as unsupported.
- DRM circumvention, or downloading DRM-protected streams.
- Google Play or App Store release.
- CloudStream settings screens outside Android.
- Accounts, cloud sync and Chromecast.

## 2. Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | Expo SDK 58, React Native 0.88.2, React 19.3.0, `@expo/ui` 58.2.x | Versions pinned together by Expo |
| D2 | One Kotlin engine, used by a server and by the Android app | CloudStream extensions need a JVM or Android runtime |
| D3 | iOS, web and desktop use the engine over HTTP; Android runs it on device | iOS and browsers cannot run CloudStream extensions |
| D4 | On the server, plugins run in a separate child process | A plugin that hangs or crashes can be killed without losing the server |
| D5 | GPL-3.0 | The engine links CloudStream's GPL-3.0 library |
| D6 | TMDB supplies Discover, search and episode data | Nuvio plugins return streams only |
| D7 | Desktop is the web build in Tauri with the engine bundled | Expo has no built-in Windows or Linux target |

### Assumptions to prove in Phase 0
- A1: CloudStream extension JARs load and run on a desktop JVM.
- A2: `quickjs-kt` runs Nuvio-format plugins on both the JVM and Android.
- A3: Expo 58 builds with Kotlin 2.3 or later and OkHttp 5.x.
- A4: The CloudStream library can be pinned to one commit and used as a dependency.

If A1 fails, CloudStream support becomes Android-only. If A3 fails, reconsider Compose Multiplatform for Android.

## 3. Architecture

```text
Expo app (root) ── EngineClient interface
      ├─ HTTP client ───────► engine/server ──► engine/worker (child process)
      └─ Expo native module ─► engine/core + runtimes
```

```text
nuvstream/
  App.tsx, app.json       Expo app (project root)
  modules/engine/         Expo native module: Android engine, player, downloads
  desktop/                Tauri wrapper
  packages/api/           OpenAPI schema and generated TypeScript types
  engine/core/            Models, plugin manager, matcher, source resolver
  engine/runtime-cs/      CloudStream adapter and JAR loader
  engine/runtime-nuvio/   QuickJS runtime and host functions
  engine/worker/          Child process that runs plugins
  engine/server/          HTTP API, relay, download jobs
  fixtures/               Test repositories, plugins, pages and media
```

`engine/core` must not import server or Android classes.

### Platform support

| Platform | CloudStream | Nuvio | Downloads saved to |
|---|---|---|---|
| Android | `.cs3` on device | On device | Device |
| Desktop | `.jar`, bundled engine | Bundled engine | Computer |
| iOS | Through server | Through server | Server, then device |
| Web | Through server | Through server | Server, then browser |

## 4. Functional requirements

### Plugin manager
- **PM-1** Add a repository by URL. Detect the format from its content: `pluginLists` means CloudStream, `scrapers` means Nuvio.
- **PM-2** Refresh and remove repositories. Removing one also removes its plugins after confirmation.
- **PM-3** Install, uninstall, enable and disable each plugin separately.
- **PM-4** Detect updates using the rules in section 6.
- **PM-5** Update one or all. Automatic updates are optional and off by default.
- **PM-6** Reject a file whose SHA-256 does not match the repository's hash.
- **PM-7** Test-load every install and update before activating it. If it fails, the working version stays active.
- **PM-8** Keep one previous version and allow rollback. A rolled-back version is not automatically updated to the version it was rolled back from.
- **PM-9** Record the last error, and offer a Test action.
- **PM-10** After two worker crashes within 60 seconds, start in safe mode with every plugin off.
- **PM-11** Show and save Nuvio plugin settings.
- **PM-12** On first install from a repository, warn that plugins are third-party code.
- **PM-13** Mark plugins that the platform cannot run, such as a `.cs3` without a JAR on desktop, and block their install.

### Discover and search
- **DS-1** Show TMDB rows, title details, seasons and episodes.
- **DS-2** Search TMDB and enabled CloudStream extensions together. Show each provider's results as they arrive.
- **DS-3** Open a CloudStream extension's own home page, search and details.
- **DS-4** One provider failing or timing out never hides results from another.

### Sources
- **SR-1** For a TMDB title, call each enabled Nuvio plugin that supports its type.
- **SR-2** For a CloudStream item, load links from that extension.
- **SR-3** Return both formats as `StreamSource` and stream them to the client as found.
- **SR-4** Show each provider as waiting, searching, found, nothing found, failed or timed out.
- **SR-5** Filter by origin, quality and type. Remove duplicates with the same URL and headers.
- **SR-6** Convert IMDb IDs to TMDB IDs. Pass `series` instead of `tv` for episodes when the Nuvio manifest declares it.
- **SR-7** Match TMDB titles to CloudStream items using section 7.

### Playback
- **PL-1** Play MP4, HLS and DASH with source headers.
- **PL-2** Support external subtitles, audio tracks, seeking and resume position.
- **PL-3** If a source fails, offer the next one without losing the position.
- **PL-4** On web, play through the server relay.
- **PL-5** On Android, apply a CloudStream extension's network interceptor.

### Downloads
- **DL-1** Queue, pause, resume, cancel, retry and delete.
- **DL-2** Download direct files, and HLS and DASH streams without DRM.
- **DL-3** Continue in the background on Android and on the server, and recover after a restart.
- **DL-4** If a link has expired, resolve the source again once before failing.
- **DL-5** Respect a CloudStream extension's `hasDownloadSupport` setting.
- **DL-6** Check free space first when the size is known. Never show a partial file as complete.
- **DL-7** Play completed downloads offline.

## 5. Data model

```ts
type Origin = "cloudstream" | "nuvio";

interface InstalledPlugin {
  id: string;                 // origin + hash of repository URL + internal name
  origin: Origin;
  repositoryUrl: string;
  name: string;
  version: string;            // CloudStream's whole number is stored as text
  previousVersion?: string;
  fileHash: string;           // always calculated by us
  hashVerified: boolean;      // true if it matched a repository hash
  enabled: boolean;
  status: "ready" | "update" | "disabled-by-author" | "failed" | "unsupported";
  lastError?: string;
}

type MediaRef =
  | { kind: "tmdb"; id: number; type: "movie" | "tv"; season?: number; episode?: number }
  | { kind: "cloudstream"; pluginId: string; provider: string; data: string };

interface StreamSource {
  id: string;                 // opaque; the server keeps the real URL for relaying
  origin: Origin;
  pluginId: string;
  provider: string;
  url: string;
  type: "file" | "hls" | "dash" | "torrent" | "unknown";
  quality?: number;           // height in pixels
  sizeBytes?: number;
  headers: Record<string, string>;
  subtitles: { url: string; language: string; headers?: Record<string, string> }[];
  drm: boolean;
  downloadable: boolean;
}
```

Web clients never receive `url` or `headers`. They receive a relay URL instead. The database is SQLite, with migrations from the first release.

## 6. Plugin formats and updates

| | CloudStream | Nuvio |
|---|---|---|
| Server file | `jarUrl`, checked with `jarHash` | JavaScript from `filename` |
| Android file | `url`, checked with `fileHash` | JavaScript from `filename` |
| Update when | Version is higher, or is `-1` and the file hash changed | Manifest version or code hash changed |
| Author disabled | `status: 0` | `enabled: false` |

Install steps:

1. Download to a temporary file with a size limit.
2. Calculate its hash and compare it with the repository hash, if there is one.
3. Test-load it in a separate worker (on Android, in the engine with a time limit).
4. Move the current version to the rollback slot.
5. Activate the new version in one database transaction.

Nuvio changes to code without a version change are shown as "Code changed" and are never applied silently.

CloudStream's `.cs3` names its plugin class in `manifest.json`. The published JARs have no manifest, so the JAR loader finds the single class that extends `BasePlugin`.

Release builds must keep every class that extensions link to. The rules are in `modules/engine/android/consumer-rules.pro`.

### Nuvio runtime
- Entry point: `getStreams(tmdbId, mediaType, season, episode)`.
- Provides `fetch`, timers, URL, base64, crypto, `cheerio`, `crypto-js` and settings, matching Nuvio's behavior.
- Uses a new QuickJS context per call, with a 60 second limit and at most 10 running together.
- Has no file system access.

## 7. Matching TMDB and CloudStream

Titles are normalized for case, accents, punctuation and spacing. TMDB alternative titles are included.

| Result | Rule | Action |
|---|---|---|
| Match | Title, type and year all agree, with one candidate | Use automatically |
| Possible | Title and type agree, but the year is missing or one year off, or there are several candidates | Ask the user |
| No match | Anything else | Show nothing for that provider |

Episodes match on season and episode number. If the numbering differs, ask the user. Save the user's choice for that title and plugin.

## 8. Engine API

The Android module offers the same operations through `EngineClient`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/v1/health` | Version, platform support and safe mode state |
| POST | `/v1/pair` | Exchange a one-time code for a device token |
| GET, POST, DELETE | `/v1/repositories` | Manage repositories |
| POST | `/v1/repositories/{id}/refresh` | Refresh one |
| GET | `/v1/plugins` | Installed and available plugins |
| POST | `/v1/plugins/{id}/{action}` | install, update, rollback, enable, disable, test |
| DELETE | `/v1/plugins/{id}` | Uninstall |
| GET, PUT | `/v1/plugins/{id}/settings` | Nuvio settings |
| GET | `/v1/discover`, `/v1/titles/{type}/{id}` | TMDB data |
| GET | `/v1/search?q=` | Results as server-sent events |
| GET | `/v1/extensions/{id}/home` | CloudStream home page |
| POST | `/v1/extensions/{id}/load` | CloudStream details |
| POST | `/v1/sources` | Sources as server-sent events |
| GET | `/v1/relay/{sourceId}` | Relay video, playlists and subtitles |
| GET, POST, DELETE | `/v1/downloads` | Manage downloads |
| POST | `/v1/downloads/{id}/{action}` | pause, resume, retry |

Errors use `{ "code", "message", "retryable" }`. Search and source streams send `provider-status`, `result` and `done` events.

## 9. Security and privacy

- **SEC-1** The server listens on `127.0.0.1` by default. Network access must be turned on and requires a paired device token.
- **SEC-2** The relay accepts only source IDs issued by the engine, never a URL. It checks the token and expires IDs.
- **SEC-3** The relay and Nuvio `fetch` block private, loopback and link-local addresses, including after redirects and DNS lookup.
- **SEC-4** The server's container runs as a non-root user with a read-only system and one writable data folder.
- **SEC-5** Logs remove tokens, cookies, authorization headers and URL queries.
- **SEC-6** No analytics. Provider requests go only to TMDB, repositories, plugins' own sites and stream hosts.

**Remaining risk:** CloudStream extensions are compiled code. On Android they have the app's permissions, and on the server they can use the worker's network access. SEC-3 cannot restrict them; the container limits the damage but does not make them safe.

Nuvio plugins can read the TMDB key, as they can in Nuvio. The settings screen must say so.

## 10. Quality targets

These are initial targets, to be measured on named test devices in Phase 3.

- **NF-1** First provider status appears within 300 ms of opening a title.
- **NF-2** A stuck plugin is stopped within 5 seconds of its time limit, and other providers continue.
- **NF-3** Search accepts typing without dropped input while results arrive.
- **NF-4** Screens meet WCAG 2.2 AA for contrast, labels, focus and target size.
- **NF-5** All screens work at 360 px wide and on a 1440 px desktop.

## 11. Screens

1. **Discover:** search, continue watching and TMDB rows.
2. **Search:** titles and extension results in separate groups.
3. **Details:** information, episodes and live source list with Play and Download.
4. **Extensions:** pick an extension, then its home page and search.
5. **Plugins:** Installed, Available and Repositories tabs, with updates and rollback.
6. **Downloads:** active, completed and failed.
7. **Player:** controls, subtitles, audio and source switching.
8. **Settings:** engine connection, TMDB key, updates and safe mode.

Every screen needs loading, empty, partial, error and offline states.
