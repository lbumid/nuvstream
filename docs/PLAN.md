# Nuvstream phased plan

Requirement IDs refer to [SPEC.md](SPEC.md). A phase is finished only when its exit check passes. Write each phase's tests alongside its code.

## Test approach

| Layer | Tool | Command or time |
|---|---|---|
| Platform-independent Kotlin | JUnit 5, MockWebServer | `modules/engine/tests`, every change |
| Client unit and component | Jest with jest-expo, React Native Testing Library | Every change |
| Android device | AndroidX Test, `scripts/` runners | Every change to native code |
| End to end | Maestro | Before each phase exit |
| Live smoke | Official CloudStream sample repository | Nightly, does not block |

Blocking tests use local fixtures, never the internet. Device tests may serve fixtures from the development computer; the app itself never needs one. Every fixed bug gets a test that failed before the fix.

Fixtures: `cs-good` v1 and v2, `cs-bad-hash`, `cs-broken`, `cs-hang`, `cs-crash`, `nuvio-good` v1 and v2, `nuvio-api`, `nuvio-hang`, `nuvio-invalid`, and a media server with MP4, HLS and DASH that can require headers, expire links or cut connections.

---

## Phase 0: Prove the risky parts

Results are in [PHASE0.md](PHASE0.md).

- T0.1 A `.cs3` loads on Android, searches and returns a playable link.
- T0.2 A Nuvio-format plugin runs on the JVM and Android with identical results.
- T0.3 A minified release build starts and makes a React Native `fetch` call.
- T0.4 A fresh clone builds using only pinned versions.

---

## Phase 1: Plugin manager

**Build:** repository parsing, storage and migrations, install, update, rollback and safe mode, plus a basic test screen.

- T1.1 Detects both repository formats and rejects invalid, oversized and unknown ones (PM-1).
- T1.2 Refresh keeps user choices; remove deletes only that repository's plugins (PM-2, PM-3).
- T1.3 Update rules: higher, equal and lower versions, `-1`, and Nuvio code changed without a version change (PM-4).
- T1.4 `cs-bad-hash` is rejected and leaves no file behind (PM-6).
- T1.5 Updating `cs-good` to `cs-broken` leaves v1 working (PM-7).
- T1.6 Rollback restores v1, and automatic update does not reinstall v2 (PM-5, PM-8).
- T1.7 Stopping the app at every install step leaves the old or new version working.
- T1.8 `cs-crash` twice within 60 seconds starts safe mode (PM-10).
- T1.9 A plugin the app cannot run is marked unsupported (PM-13).
- T1.10 Each database migration preserves data.
- T1.11 Nothing installs or updates without consent, and plugin files are private and read-only (SEC-1, SEC-2).

**Exit check:** on a phone, add a repository, then install, update and roll back a plugin.

---

## Phase 2: Run plugins

**Build:** CloudStream home, search, details and links; all Nuvio host functions and settings; TMDB client; source resolver with events.

- T2.1 `cs-good` returns the expected home page, results, episodes and links (DS-3, SR-2).
- T2.2 `nuvio-api` output matches results captured from Nuvio's own runtime.
- T2.3 IMDb IDs, `tv` and `series`, and missing seasons are passed correctly (SR-1, SR-6).
- T2.4 `nuvio-invalid` gives a provider error, not an app error (SR-4).
- T2.5 With `cs-hang` and `nuvio-hang` running, other providers still return (DS-4, NF-2).
- T2.6 Both formats produce valid `StreamSource` values without duplicates (SR-3, SR-5).
- T2.7 Nuvio settings are saved and reach the plugin (PM-11).
- T2.8 Private addresses are blocked directly, by redirect and by DNS change (SEC-3).
- T2.9 Known secrets never appear in logs (SEC-5).

**Exit check:** real Nuvio plugins and CloudStream extensions return links on a phone.

---

## Phase 3: Screens and player

**Build:** an agreed UI prototype, all screens except Downloads, and a Media3 player.

- T3.1 Results appear in groups as they arrive; an old search never replaces a newer one (DS-2, NF-3).
- T3.2 Every screen shows loading, empty, partial, error and offline states.
- T3.3 Install, update, rollback, disable, test and first-install warning work from the UI (PM-9, PM-12).
- T3.4 Details show seasons, episodes and live provider status (DS-1, SR-4, NF-1).
- T3.5 MP4, HLS and DASH play with headers, subtitles and interceptors (PL-1, PL-2, PL-4, PL-5).
- T3.6 If a source fails, the next continues from the same position (PL-3).
- T3.7 Accessibility checks and a screen-reader pass (NF-4).
- T3.8 Layout checks on a small phone and a tablet (NF-5).

**Exit check:** add a repository, install a plugin, find a title and play it.

---

## Phase 4: Downloads

- T4.1 Queue, pause, resume, cancel, retry and delete (DL-1).
- T4.2 Direct, HLS and DASH downloads match expected duration and tracks (DL-2).
- T4.3 Downloads recover from lost network, app kill and reboot (DL-3).
- T4.4 An expired link is resolved again exactly once (DL-4).
- T4.5 DRM streams and extensions without download support cannot be downloaded (DL-5).
- T4.6 A full disk gives a clear error and no "complete" file (DL-6).
- T4.7 Completed files play in airplane mode (DL-7).

**Exit check:** a large download finishes on a phone with the screen off and plays offline.

---

## Phase 5: Combine CloudStream with TMDB

- T5.1 A labelled set of at least 200 matching cases (SR-7).
- T5.2 Automatic matches have no wrong results in that set.
- T5.3 The automatic match rate does not fall below the saved baseline.
- T5.4 A user's choice is remembered and can be changed.
- T5.5 One details page plays and downloads sources from both formats.

---

## Phase 6: Release

- T6.1 Signed APK installs and upgrades while keeping plugins, settings and downloads.
- T6.2 Tests pass on the oldest supported Android version and the newest.
- T6.3 Network capture and permission review (SEC-4, SEC-6).
- T6.4 Source code and licences are available with each release.

---

## Later
Android TV, iOS with Nuvio plugins only, torrents, Chromecast and sync.
