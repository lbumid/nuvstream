# Nuvstream specification

Status: draft 2, 2026-12-27. Everything runs inside the app; there is no PC or server component. The build order and tests are in [PLAN.md](PLAN.md).

## 1. Purpose

Nuvstream is one Android app that installs CloudStream extensions and Nuvio plugins, then uses them to browse, stream and download, all on the device.

### Not in version 1
- Any server, companion program or relay.
- Web and desktop. Browsers block the plugins' requests.
- iOS. It could later run Nuvio plugins, but not CloudStream extensions, which need Android.
- Bundled repositories or plugins. Users add their own.
- Torrent playback, DRM circumvention or downloading DRM streams.
- Google Play release, accounts, cloud sync and Chromecast.

## 2. Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | Expo SDK 58, React Native 0.88.2, React 19.3.0, `@expo/ui` 58.2.x, Uniwind 1.14.x, `ky`, `drizzle-orm` + `expo-sqlite` | Versions pinned together by Expo; Expo UI for native controls, Uniwind for custom layout, `ky` for HTTP, Drizzle for SQLite |
| D2 | App logic and plugin manager live in TypeScript (`src/shared/services/`); `modules/engine` is a thin Kotlin runtime bridge | Minimizes native code; Kotlin holds only what JS cannot do (`.cs3` `PathClassLoader`, QuickJS execution, read-only DEX flag, uncaught crash hook) |
| D3 | Android first | It is the only platform that runs both formats in the app |
| D4 | GPL-3.0 | The app links CloudStream's GPL-3.0 library |
| D5 | TMDB supplies Discover, search and episode data | Nuvio plugins return streams only |

## 3. Architecture

```text
Screens in src/app (Expo)
        |
src/shared/services/ (TypeScript: plugin manager, ky HTTP, Drizzle + expo-sqlite, expo-file-system, expo-crypto)
        |  minimal native calls
modules/engine (thin Kotlin bridge)
        |-- CloudStream: .cs3 load/test/run with PathClassLoader
        |-- Nuvio: JS load/test/run with QuickJS
        '-- setFileReadOnly + uncaught crash counter (safe mode)
```

```text
nuvstream/
  src/
    app/                     Screens and layouts (Expo Router routes only)
    components/              UI shared between features
    features/<name>/         Logic, hooks and UI belonging to one feature
    constants/               Fixed values
    utils/                   Small functions with no app knowledge
    types/                   Shared TypeScript declarations
  modules/engine/android/    Engine, player and downloads
  modules/engine/tests/      JVM tests and fixtures for the platform-independent Kotlin
  assets/  scripts/  docs/
```

Imports use `@/` for `src/` and `@engine` for the native module. Add a folder only when it has something to hold.

Code under `nuvstream/` in the module must not import Android classes, so it can be tested on the JVM.

## 4. Functional requirements

### Plugin manager
- **PM-1** Add repositories by link: a URL with or without scheme or file name, a GitHub page, a `cloudstreamrepo://` or `cs.repo` link, or a CloudStream short code; several at once. Detect the format from its content: `pluginLists` means CloudStream, `scrapers` means Nuvio. Broken entries and plugin lists are skipped and shown; the repository fails only when nothing is usable. `cloudstreamrepo://` and `https://cs.repo` links open the app with the link filled in.
- **PM-1a** The same box adds Stremio-style add-ons, recognised by their manifest (`id`, `resources`, `types`). `stremio://` links open the app like repository links. Each add-on has a switch and Remove, and is shown by name and host only. Add-ons are listed under Installed; tapping one offers Remove.
- **PM-2** Refresh and remove repositories. A refresh that skipped anything keeps the saved entries it did not see. Removing one also removes its plugins after confirmation.
- **PM-3** Install, uninstall, enable and disable each plugin separately.
- **PM-3b** Installed plugins and extensions, installable entries and add-ons share one card: icon (first letter when there is none), name, kind, repository or host, language, version, what it offers, test result and last error. An extension with several providers shows how many are on, and its page lists them, each with a switch.
- **PM-3a** An extension can register several providers. Each is searched, browsed, tested and switched on or off by itself; the extension's switch turns off all of them. Switches survive updates and rollback. A provider's id is the plugin id, plus `#` and its name when the extension has more than one.
- **PM-4** Detect updates using the rules in section 6.
- **PM-5** Update one or all. Automatic updates are optional and off by default.
- **PM-6** Reject a file whose SHA-256 does not match the repository's hash.
- **PM-7** Test-load every install and update before activating it. If it fails, the working version stays active.
- **PM-8** Keep one previous version and allow rollback. A rolled-back version is not automatically updated to the version it was rolled back from.
- **PM-9** Record the last error, and offer a Test action.
- **PM-10** After two app crashes within 60 seconds, start in safe mode with every plugin off.
- **PM-11** Show and save Nuvio plugin settings.
- **PM-12** On first install from a repository, warn that plugins are third-party code.
- **PM-13** Mark plugins the app cannot run and block their install.

### Discover and search
- **DS-1** Show TMDB rows, title details, seasons and episodes.
- **DS-2** Search TMDB and enabled CloudStream extensions together. Show each provider's results as they arrive.
- **DS-3** Open a CloudStream extension's own home page, search and details.
- **DS-4a** Home adds a row for each catalog of an enabled add-on that needs no required extra; "See all" pages by `skip`. Search also asks catalogs that take `search`. A failing or empty catalog shows nothing.
- **DS-4b** An add-on entry with an IMDb or TMDB id opens the TMDB details page. Any other id (or an IMDb id TMDB cannot resolve) opens a page built from an add-on's `meta` resource, with its videos as episodes.
- **DS-4** One provider failing or timing out never hides results from another.

### Sources
- **SR-1** For a TMDB title, call each enabled Nuvio plugin that supports its type.
- **SR-2** For a CloudStream item, load links from the provider it came from, or the extension's first when that is not saved.
- **SR-3** Return both formats as `StreamSource` and stream them to the client as found.
- **SR-4** Show each provider as waiting, searching, found, nothing found, failed or timed out.
- **SR-5** Filter by origin, quality and type. Remove duplicates with the same URL and headers.
- **SR-6** Convert IMDb IDs to TMDB IDs. Pass `series` instead of `tv` for episodes when the Nuvio manifest declares it.
- **SR-7** Match TMDB titles to CloudStream items using section 7.
- **SR-8** Ask each enabled add-on whose `stream` resource covers the type and id: the IMDb id (`tt…` or `tt…:season:episode`), or `tmdb:` when the add-on names it. Direct, HLS, DASH and torrent results become sources with origin `addon`; website, YouTube and Usenet results are left out. One add-on failing never hides the others.
- **SR-9** Add-on subtitles come from the same saved add-ons, including those saved before add-ons had their own table.
- **SR-10** A video from an add-on page is asked of every enabled add-on whose `stream` resource covers its type and id, and also takes the streams inside the listing add-on's `meta`. What is saved names the add-on by id, never by address.

### Playback
- **PL-1** Play MP4, HLS and DASH with source headers.
- **PL-2** Support external subtitles, audio tracks, seeking and resume position.
- **PL-3** If a source fails, offer the next one without losing the position.
- **PL-4** Send each source and subtitle its own headers, including HLS and DASH segment requests.
- **PL-5** Apply a CloudStream extension's network interceptor.
- **PL-6** Play with ExoPlayer, and with MPV what ExoPlayer cannot. The viewer can choose either.
- **PL-7** Apply the viewer's subtitle size, colour and delay to subtitles inside the video too. Draw ASS/SSA with libass.
- **PL-8** Offer audio boost, night mode, and an audio delay remembered per output device.
- **PL-9** Play ClearKey streams whose source hands out the keys. They stay excluded from downloads.

### Downloads
- **DL-1** Queue, pause, resume, cancel, retry and delete.
- **DL-2** Download direct files, and HLS and DASH streams without DRM.
- **DL-3** Continue in the background and recover after the app or device restarts.
- **DL-4** If a link has expired, resolve the source again once before failing.
- **DL-5** Respect a CloudStream extension's `hasDownloadSupport` setting.
- **DL-6** Check free space first when the size is known. Never show a partial file as complete.
- **DL-7** Play completed downloads offline.

## 5. Data model

```ts
type Origin = "cloudstream" | "nuvio";   // plugins
type SourceOrigin = Origin | "addon";       // sources and downloads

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
  id: string;
  origin: SourceOrigin;
  pluginId: string;           // for add-ons, a hash of the manifest address
  providerId?: string;        // see PM-3a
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

The database is SQLite on the device, with migrations from the first release.

## 6. Plugin formats and updates

| | CloudStream | Nuvio |
|---|---|---|
| File | `url` (`.cs3`), checked with `fileHash` | JavaScript from `filename` |
| Update when | Version is higher, or is `-1` and the file hash changed | Manifest version or code hash changed |
| Author disabled | `status: 0` | `enabled: false` |

Install steps:

1. Download to a temporary file with a size limit.
2. Calculate its hash and compare it with the repository hash, if there is one.
3. Test-load it with a time limit.
4. Move the current version to the rollback slot.
5. Activate the new version in one database transaction.

Nuvio changes to code without a version change are shown as "Code changed" and are never applied silently.

A `.cs3` names its plugin class in `manifest.json`. The file must be read-only before loading.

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

Episodes match on season and episode number. Of subbed and dubbed listings of one episode, subbed is used first. If the numbering differs, ask the user. Save the user's choice for that title and plugin.

## 8. Engine module interface

| Area | Calls | Events |
|---|---|---|
| Repositories | list, add, refresh, remove | changed |
| Plugins | list, install, update, rollback, enable, disable, uninstall, test, settings | changed, progress |
| Browse | home, search, load | provider status, results |
| Sources | resolve, cancel | provider status, source |
| Downloads | list, add, pause, resume, retry, delete | progress |
| State | platform support, safe mode | |

TMDB calls are made by the TypeScript app. Errors carry `code`, `message` and `retryable`.

## 9. Security and privacy

- **SEC-1** Plugins and updates are installed only on a user action, or by automatic update when the user turned it on.
- **SEC-2** Plugin files and settings stay in app-private storage, and plugin files are read-only.
- **SEC-3** Nuvio `fetch` blocks private, loopback and link-local addresses, including after redirects and DNS lookup.
- **SEC-4** The app requests only the Android permissions its features need.
- **SEC-5** Logs remove tokens, cookies, authorization headers and URL queries.
- **SEC-6** No analytics. Requests go only to TMDB, repositories, plugins' own sites, add-ons and stream hosts.
- **SEC-7** An add-on's address can hold account keys. Screens show only its host, and errors and reports never contain the address.

**Remaining risk:** CloudStream extensions are compiled code that runs with every permission the app has, including its data. A hung or crashing extension also affects the app itself. Users must be told this before installing.

Nuvio plugins can read the TMDB key, as they can in Nuvio. The settings screen must say so.

## 10. Quality targets

These are initial targets, to be measured on named test devices in Phase 3.

- **NF-1** First provider status appears within 300 ms of opening a title.
- **NF-2** A provider past its time limit is reported within 5 seconds, and other providers continue.
- **NF-3** Search accepts typing without dropped input while results arrive.
- **NF-4** Screens meet WCAG 2.2 AA for contrast, labels, focus and target size.
- **NF-5** All screens work at 360 px wide and on a tablet.

## 11. Screens

1. **Discover:** search, continue watching and TMDB rows.
2. **Search:** titles and extension results in separate groups.
3. **Details:** information, episodes and live source list with Play and Download.
4. **Extensions:** pick an extension, then its home page and search.
5. **Plugins:** Installed, Available and Repositories tabs, with updates and rollback.
6. **Downloads:** active, completed and failed.
7. **Player:** controls, subtitles, audio and source switching.
8. **Settings:** TMDB key, updates and safe mode.

Every screen needs loading, empty, partial, error and offline states.

## 12. Importing a CloudStream backup

Settings > Import from CloudStream reads a `CS3_Backup_*.txt` file, up to 20 MB. A summary shows what it holds, and nothing changes before Import is pressed.

- **IM-1** Repositories are added as a pasted link is. Nothing is installed. A failure shows the host only.
- **IM-2** Favorites go to Favorites. Bookmarks go to the lists Watching, Completed, On hold, Dropped and Plan to watch, made only when needed.
- **IM-3** Titles are matched to TMDB by the saved IMDb or TMDB id, then by exact title, type and year. Without a year there must be a single exact title. The rest are listed. Without a TMDB key only repositories are imported.
- **IM-4** Watch progress is kept for movies and for episodes with a season and number. CloudStream only records when the last watched episode was played, so any other entry never replaces progress already in Nuvstream.
- **IM-5** Only the CloudStream account with the most data is imported. Subscriptions, "marked as watched" ticks, settings, plugins and logins are not.
