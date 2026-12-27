# Phase 0 results

Last updated 2026-12-27.

| Assumption | Status | Evidence |
|---|---|---|
| A1: CloudStream JARs run on a desktop JVM | **Proven** | `InternetArchiveLiveTest` passed: search, details and a 1080p `video/mp4` link answering HTTP 206 |
| A2: `quickjs-kt` runs Nuvio-format plugins on JVM and Android | **Runs on both** | JVM: 3 tests passed. Android: reported passing on a phone. Identical output (T0.2) not compared |
| A3: Expo 58 works with Kotlin 2.4.10 and OkHttp 5.3.2 | **Partly proven** | Minified release build succeeded and the `.cs3` check was reported passing on a phone. React Native `fetch` result not yet confirmed |
| A4: A clean checkout builds from pinned versions | **Not tested** | |

The phone results were reported by the project owner using `dist/nuvstream-phase0-arm64.apk`. Device model and Android version were not recorded.

## Pinned versions

| Component | Version |
|---|---|
| Expo / React Native / React | 58.1.x / 0.88.2 / 19.3.0 |
| Kotlin | 2.4.10 |
| OkHttp | 5.3.2 |
| CloudStream library | `dce18a3020` |
| NiceHttp | 0.4.18 |
| quickjs-kt | 1.0.15 |
| Sample extensions | `recloudstream/extensions@fcb6101` |

## Commands

```bash
cd engine && ./gradlew test            # offline tests
cd engine && ./gradlew test -Plive     # includes the internet test
node scripts/phase0-android.mjs   # device checks, needs an x86_64 or matching APK
```

## Findings

- Published CloudStream JARs have no `manifest.json`, so the loader finds the one class extending `BasePlugin`.
- NiceHttp depends on the JVM build of OkHttp, which must be excluded on Android.
- Release builds need the keep rules in `modules/engine/android/consumer-rules.pro`.
