# Nuvio and CloudStream compatibility plan

Goal: someone who uses Nuvio or CloudStream can bring what they have to Nuvstream, and it plays and downloads.

Requirement IDs refer to [SPEC.md](SPEC.md). Phases run in order. A phase is finished when its tests pass, `npm run typecheck`, `npm test`, `npm run lint` and the engine tests are clean, and its device check is done. Every fixed bug gets a test that failed before the fix where the code can run off the device.

## Rules for every phase

- Existing plugin IDs, plugin settings, downloads, watch progress and lists keep working after an update. Database changes are new migrations that keep existing rows.
- `StreamSource.provider` is a display name that download resume matches on. Never change what it holds. Identity goes in separate fields.
- Nothing installs or is added without the user saying so.
- No real third-party repository, add-on or extension is named or bundled. Tests use local fixtures and the `.test` domain.
- Keep the UI simple, and follow [the code standards](guidelines/code-standards.md).

---

## Phase C1: Play what extensions already return

**Build**

- CloudStream pages other than movies and series: anime episodes (subbed and dubbed), live streams and torrents. Today they lose their episodes or their link.
- Each episode says whether it is subbed or dubbed. The extension's details page offers a choice when it has both. Matching a TMDB title prefers subbed and falls back to dubbed.
- Nuvio manifests: read `contentLanguage`, and block plugins whose `supportedPlatforms` or `disabledPlatforms` rule out Android.
- Stream results: read sizes such as `"1.5 GB"`, `behaviorHints.videoSize`, and headers in `behaviorHints.proxyHeaders.request`.

**Tests**

- C1.1 Subbed and dubbed episodes with the same number match one episode, subbed first.
- C1.2 `contentLanguage` is kept and can be filtered by each language.
- C1.3 A plugin for another platform is marked unsupported.
- C1.4 Text and number sizes, and proxy headers, reach the `StreamSource`.

**Device check:** the engine compiles and an extension's page still opens and plays.

---

## Phase C2: Add any link, and survive broken entries

**Build**

- One function turns what was typed or opened into addresses to try: full links, links without `https://` or `/manifest.json`, GitHub pages (`manifest.json`, then `repo.json`), `cloudstreamrepo://`, `cs.repo`, and CloudStream short codes.
- Several links can be pasted at once. Each reports its own result.
- One broken entry or plugin list is skipped and reported. The repository fails only when nothing in it is usable.
- A refresh that skipped anything keeps the old entries it did not see, so installed plugins keep getting updates.
- `cloudstreamrepo://` and `https://cs.repo` links open the app with the link filled in. Nothing is added until the user presses Add.
- After adding, offer to install everything from the repository.

**Tests**

- C2.1 Every link form gives the expected addresses.
- C2.2 One bad entry among good ones, for CloudStream and Nuvio, keeps the good ones and names the bad one.
- C2.3 One failed plugin list out of two keeps the other. All failing is an error.
- C2.4 A refresh with a failed list keeps the old entries and installed plugins. A clean refresh removes what is gone.
- C2.5 The migration keeps existing repositories.

**Device check:** add the official CloudStream sample repository by link and by opening a `cloudstreamrepo://` address.

---

## Phase C3: Nuvio's Stremio add-ons

**Build, part 1: streams and subtitles**

- Add-ons are saved in their own table with their manifest, order and switch. Subtitle add-ons already saved move into it.
- The same Add box recognises an add-on by its manifest. `stremio://` links open the app like repository links.
- Enabled add-ons that offer streams for a title are asked together with plugins and extensions, and their results use the same source sheet, player and downloads, including finding an expired download link again.
- Results that only open a website, YouTube or Usenet are left out.
- An add-on's address can hold account keys. Screens show only its host, and errors and reports never contain the address.

**Build, part 2: catalogs and details**

- Home shows the catalogs of enabled add-ons, and search asks the catalogs that support it.
- A title with an IMDb or TMDB id opens the normal details page. Any other id opens a page built from the add-on's own details.

**Tests**

- C3.1 Resource addresses keep the query, and encode ids, as Nuvio does.
- C3.2 `resources` in short and long form, `types` and `idPrefixes` decide which add-ons are asked.
- C3.3 Direct, HLS and torrent streams with headers, sizes and subtitles become sources. Unplayable ones are left out.
- C3.4 One add-on failing or hanging does not hide others.
- C3.5 Saved subtitle add-ons survive the migration.
- C3.6 No error text or report contains an add-on's address.

**Device check:** a local test add-on shows a catalog, plays a stream and downloads it.

---

## Phase C4: Every provider in an extension, on one shared card

**Build**

- The engine runs a named provider of an extension. Without a name it uses the first, so saved data keeps working.
- Loading a file twice, updating or removing it leaves no stale or duplicate providers.
- One `Provider` item covers a Nuvio plugin (one provider, same ID as today), each provider in a CloudStream extension, and an add-on. Search, Browse, the source sheet, tests and limits work per provider.
- Each provider has its own switch. The extension's switch still turns off all of them.
- One card for every kind: icon, name, kind, language, version, what it offers, test result, and its providers when there is more than one.

**Tests**

- C4.1 Nuvio provider IDs, settings and switches are unchanged.
- C4.2 Two providers in one extension give separate search groups and source chips, and one failing does not hide the other.
- C4.3 Links load from the provider a title came from. Old saved titles without one use the first.
- C4.4 The concurrency limit counts providers.

**Device check:** a test extension with two providers shows both, and each can be browsed, switched off and played.

---

## Phase C5: Import a CloudStream backup

**Build**

- Choose a CloudStream backup file, see what it holds, and pick what to import: repositories, favourites and bookmarks, and watch progress.
- Repositories are added the same way as in C2. CloudStream leaves installed extensions out of its backup, so the user installs them from the imported repositories.
- Favourites and bookmarks are matched to TMDB by saved ids, then by exact title, type and year. What cannot be matched is listed, not guessed.
- Importing twice changes nothing, and newer progress in Nuvstream is kept.

**Tests**

- C5.1 A backup fixture gives the expected repositories, titles and progress.
- C5.2 A damaged or unrelated file is refused and changes nothing.
- C5.3 Importing twice gives the same result, and newer progress wins.

**Device check:** import a fixture backup and see its repositories and titles.

---

## Later

Torrent downloads, solving Cloudflare challenges, built-in debrid accounts, and copying a Nuvio account. The last needs the Nuvio project's permission, because it uses their private server.
