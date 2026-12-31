import type { CatalogItem, CatalogPersonCredit } from './catalog.types.ts';

/** Drops repeats of the same title, so lists keep unique keys. */
export function dedupeMedia<T extends { id: number; media_type?: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.media_type ?? 'media'}-${item.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const titleOf = (item: CatalogItem) => item.title ?? item.name ?? '';
export const dateOf = (item: CatalogItem) => item.release_date || item.first_air_date || '';
export const yearOf = (item: CatalogItem) => dateOf(item).slice(0, 4);

export type SortField = 'default' | 'rating' | 'year' | 'title';
export type SortOrder = 'asc' | 'desc';

export function sortItems<T extends CatalogItem>(items: T[], field: SortField, order: SortOrder): T[] {
  if (field === 'default') return items;
  const compare: Record<Exclude<SortField, 'default'>, (a: T, b: T) => number> = {
    rating: (a, b) => (a.vote_average ?? 0) - (b.vote_average ?? 0),
    year: (a, b) => yearOf(a).localeCompare(yearOf(b)),
    title: (a, b) => titleOf(a).localeCompare(titleOf(b)),
  };
  return [...items].sort((a, b) => (order === 'desc' ? -1 : 1) * compare[field](a, b));
}

export type FilmDept = 'all' | 'Acting' | 'Directing' | 'Writing' | 'Production';
export type FilmSort = 'popularity' | 'release_date' | 'vote_average';

export function filmography(credits: CatalogPersonCredit[], dept: FilmDept, sort: FilmSort): CatalogPersonCredit[] {
  const matching = credits.filter((c) => c.poster_path && (dept === 'all' || c.department === dept));
  const value: Record<FilmSort, (c: CatalogPersonCredit) => number> = {
    popularity: (c) => c.popularity ?? 0,
    release_date: (c) => Date.parse(dateOf(c)) || 0,
    vote_average: (c) => c.vote_average ?? 0,
  };
  return dedupeMedia(matching).sort((a, b) => value[sort](b) - value[sort](a));
}

const TALK_GENRE = 10767;

/** Someone turning up as themselves on a talk show. Hosting one is their own work, so it stays. */
const isTalkShowVisit = (c: CatalogPersonCredit) =>
  !!c.genre_ids?.includes(TALK_GENRE) && !/\bhost\b/i.test(c.character ?? '') && c.department === 'Acting';

/** Someone's most popular, newest released and not yet released titles. */
export function personShelves(credits: CatalogPersonCredit[], today: string, limit = 15) {
  const all = filmography(credits, 'all', 'popularity');
  const byDate = all.filter((c) => dateOf(c)).sort((a, b) => dateOf(a).localeCompare(dateOf(b)));
  return {
    popular: all.filter((c) => !isTalkShowVisit(c)).slice(0, limit),
    latest: byDate.filter((c) => dateOf(c) <= today).reverse().slice(0, limit),
    upcoming: byDate.filter((c) => dateOf(c) > today).slice(0, limit),
  };
}

/** Whole years, counting whether the birthday has passed yet. */
export function ageOn(birthday: string, date: string): number | null {
  const [by, bm, bd] = birthday.split('-').map(Number);
  const [y, m, d] = date.split('-').map(Number);
  if (!by || !y) return null;
  return y - by - (m! < bm! || (m === bm && d! < bd!) ? 1 : 0);
}

export function initials(name: string): string {
  return name
    .split(' ')
    .map((word) => word[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

const GENRES: Record<number, string> = {
  12: 'Adventure', 14: 'Fantasy', 16: 'Animation', 18: 'Drama', 27: 'Horror', 28: 'Action', 35: 'Comedy',
  36: 'History', 37: 'Western', 53: 'Thriller', 80: 'Crime', 99: 'Documentary', 878: 'Science Fiction',
  9648: 'Mystery', 10402: 'Music', 10749: 'Romance', 10751: 'Family', 10752: 'War', 10759: 'Action & Adventure',
  10762: 'Kids', 10763: 'News', 10764: 'Reality', 10765: 'Sci-Fi & Fantasy', 10766: 'Soap', 10767: 'Talk',
  10768: 'War & Politics', 10770: 'TV Movie',
};

export const genreName = (item: CatalogItem) => GENRES[item.genre_ids?.[0] ?? 0] ?? null;

export type CatalogFilters = {
  year: string | null;
  genreId: number | null;
  minRating: number | null;
  mediaType?: 'all' | 'movie' | 'tv';
};

export const EMPTY_CATALOG_FILTERS: CatalogFilters = {
  year: null,
  genreId: null,
  minRating: null,
};

export function activeFilterCount(filters: CatalogFilters, includeMediaType = false): number {
  return (
    (filters.year ? 1 : 0) +
    (filters.genreId !== null ? 1 : 0) +
    (filters.minRating !== null ? 1 : 0) +
    (includeMediaType && filters.mediaType && filters.mediaType !== 'all' ? 1 : 0)
  );
}

/** Collects years (newest first) and genres (alphabetical) present in a list of items. */
export function availableFilterOptions(items: CatalogItem[]): {
  years: string[];
  genres: { id: number; name: string }[];
} {
  const yearSet = new Set<string>();
  const genreMap = new Map<number, string>();
  for (const item of items) {
    const year = yearOf(item);
    if (year.length === 4) yearSet.add(year);
    for (const id of item.genre_ids ?? []) {
      const name = GENRES[id];
      if (name) genreMap.set(id, name);
    }
  }
  return {
    years: [...yearSet].sort((a, b) => b.localeCompare(a)),
    genres: [...genreMap.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export function filterItems<T extends CatalogItem>(items: T[], filters: CatalogFilters): T[] {
  return items.filter((item) => {
    if (filters.mediaType && filters.mediaType !== 'all' && item.media_type !== filters.mediaType) return false;
    if (filters.year && yearOf(item) !== filters.year) return false;
    if (filters.genreId !== null && !item.genre_ids?.includes(filters.genreId)) return false;
    if (filters.minRating !== null && (item.vote_average ?? 0) < filters.minRating) return false;
    return true;
  });
}
