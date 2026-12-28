# Audit of cloudplex (before porting discovery, search, details and artist pages)

Read at commit `2529e44`.

## Kept

- `src/app` routes with private `_components/`; reused code in `src/shared`.
- Screens that coordinate and sections that draw.
- Repositories for database access, React Query key factories, one `routes` builder.
- Kebab-case file names enforced by lint.

## Bugs found, and fixed in the port

- Artist page: Acting, Directing and Writing tabs never appeared. Crew credits were dropped and
  cast credits have no department.
- Light theme: the artist page, collection box and season buttons had hard-coded dark colors, leaving
  white text on white.
- Continue Watching showed two made-up titles when empty, and real entries always read 25%.
- The home banner labelled every title "Action".
- Age was the difference of calendar years.
- The details page sorted React Query's cached collection in place.
- Cast was requested twice (it is already in the details response).
- TV "Play" always opened episode 1.
- Trailers failed for videos YouTube serves only as separate picture and sound tracks; these now play
  through a DASH manifest (`youtube/dash.ts`).

## Found on the emulator, in Nuvstream itself

- Any server that set a cookie crashed the app: React Native's `okhttp-urlconnection` 4.x does not
  work with the engine's OkHttp 5. The engine now raises it to the same version.

## Not copied

- `hero-carousel.slider.tsx`, an unused second banner.
- About 20 path aliases pointing at the same folders. `@/` is enough.
- `docs/architecture.md` describes a layout the code does not have, and the standards ask for PascalCase
  file names while lint requires kebab-case.
- cloudplex's own sources screen, profiles, sync and layout settings, which were not part of this work.

## Still true of the port

- TMDB only for discovery; extension titles appear in search.
- OMDb scores need `EXPO_PUBLIC_OMDB_API_KEY` at build time.
- Trailers are resolved through YouTube's internal player API, which can change without notice.

## Layout changed after the port

The details and artist pages now follow Nuvio's simpler layout: one heading style, a wide Play button with
less common actions in a menu, episodes first for series, Cast, Trailers and More Like This as tabs, and
short rows on the artist page with the full list behind "See all". The features are the same as cloudplex.
