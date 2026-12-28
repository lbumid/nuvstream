# Code standards

Adapted from the cloudplex project; see [the audit](../audit-cloudplex.md) for what was changed and why.

## Layout

```
src/
├── app/                 # Expo Router routes only, plus each route's private parts
│   └── <route>/_components/   # screens, sections and hooks used by that route alone
└── shared/
    ├── ui/              # reusable components and theme values
    ├── services/<name>/ # headless logic, one folder per concern, with __tests__/
    ├── state/           # Zustand stores
    ├── query/           # the React Query client
    ├── navigation/      # route builders
    ├── types/, utils/, constants/
```

- A route file reads its params and hands them to a screen in `_components/`.
- A `_components/` folder is never imported from another route. Code two routes need moves to `shared/`.
- Import with `@/`. Inside a service folder, relative imports ending in `.ts` are used so Node can run the tests.
- File names are kebab-case: `poster-card.tsx`, `details.screen.tsx`, `lists.repository.ts`, `tmdb.service.ts`, `use-lists-store.ts`.
- Named exports everywhere except route files, which need a default export.

## State and data

- Network data goes through React Query hooks, with keys from `query-keys.ts`.
- Database access goes through repository functions that take the database, so tests can run them.
- Never write a route string by hand: add it to `shared/navigation/routes.ts`.

## UI

- Colors come from the tokens in `global.css` (`bg-screen`, `text-foreground`, ...) or `useColors()`.
  Literal colors are only for things drawn over pictures (badges, scrims, star gold, IMDb yellow).
- Fonts are `font-t3-regular`, `font-t3-medium` and `font-t3-bold`.
- Check both light and dark.

## Before calling work done

```
npm run typecheck
npm test
npm run lint
```
