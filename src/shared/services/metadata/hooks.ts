import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query';

import type { CatalogItem, MediaType } from './catalog.types';
import { BROWSE_GENRES, type BrowseGenre } from './genres';
import { getOmdbRatings } from './omdb.service';
import { catalogKeys } from './query-keys';
import { tmdb } from './tmdb.service';

const DAY_MS = 24 * 60 * 60 * 1000;

export type SectionId = 'trending' | 'popular' | 'topRated';

const SECTIONS: Record<SectionId, (type: MediaType, page: number) => Promise<CatalogItem[]>> = {
  trending: tmdb.getTrending,
  popular: tmdb.getPopular,
  topRated: tmdb.getTopRated,
};

const nextPage = (last: unknown[], pages: unknown[][]) => (last.length ? pages.length + 1 : undefined);

/** TMDB pages hold 20 titles; a scrolling list takes a few together, so the next ones are there before it needs them. */
const BATCH = 3;

async function batch<T>(page: number, fetchPage: (tmdbPage: number) => Promise<T[]>): Promise<T[]> {
  const first = (page - 1) * BATCH + 1;
  return (await Promise.all(Array.from({ length: BATCH }, (_, i) => fetchPage(first + i)))).flat();
}

export function useSection(id: SectionId, type: MediaType) {
  return useQuery({ queryKey: [...catalogKeys.section(id, type), 1], queryFn: () => SECTIONS[id](type, 1) });
}

export function useInfiniteSection(id: SectionId, type: MediaType) {
  return useInfiniteQuery({
    queryKey: catalogKeys.section(id, type),
    queryFn: ({ pageParam }) => batch(pageParam, (page) => SECTIONS[id](type, page)),
    initialPageParam: 1,
    getNextPageParam: nextPage,
  });
}

/** A backdrop for each genre tile, from its popular movies, no two alike. Missing until loaded. */
export function useGenreBackdrops(): (string | undefined)[] {
  const results = useQueries({
    queries: BROWSE_GENRES.map((genre) => ({
      queryKey: catalogKeys.genreArt(genre.id),
      queryFn: () => tmdb.discover('movie', genre.movie),
      staleTime: DAY_MS,
    })),
  });
  const used = new Set<string>();
  return results.map(({ data }) => {
    const path = data?.find((item) => item.backdrop_path && !used.has(item.backdrop_path))?.backdrop_path;
    if (path) used.add(path);
    return path ?? undefined;
  });
}

/** Movies and TV of one genre, taking turns so neither type buries the other. */
export function useInfiniteGenre(genre: BrowseGenre) {
  return useInfiniteQuery({
    queryKey: catalogKeys.genre(genre.id),
    queryFn: async ({ pageParam }) => {
      const [movies, shows] = await Promise.all([
        batch(pageParam, (page) => tmdb.discover('movie', genre.movie, page)),
        genre.tv ? batch(pageParam, (page) => tmdb.discover('tv', genre.tv, page)) : [],
      ]);
      return Array.from({ length: Math.max(movies.length, shows.length) }, (_, i) => [movies[i], shows[i]])
        .flat()
        .filter((item): item is CatalogItem => !!item);
    },
    initialPageParam: 1,
    getNextPageParam: nextPage,
  });
}

export function useInfiniteSearch(query: string) {
  const trimmed = query.trim();
  return useInfiniteQuery({
    queryKey: catalogKeys.infiniteSearch(trimmed),
    queryFn: ({ pageParam }) => batch(pageParam, (page) => tmdb.search(trimmed, page)),
    initialPageParam: 1,
    getNextPageParam: nextPage,
    enabled: trimmed.length > 0,
  });
}

export function useTitleDetails(id: number, type: MediaType) {
  return useQuery({ queryKey: catalogKeys.details(id, type), queryFn: () => tmdb.getDetails(id, type) });
}

export function useSeason(tvId: number, season: number) {
  return useQuery({
    queryKey: catalogKeys.season(tvId, season),
    queryFn: () => tmdb.getSeason(tvId, season),
    enabled: season >= 0,
  });
}

export function useCertification(id: number, type: MediaType) {
  return useQuery({
    queryKey: catalogKeys.certification(id, type),
    queryFn: () => tmdb.getCertification(id, type),
  });
}

export function useCollection(id: number | undefined) {
  return useQuery({
    queryKey: catalogKeys.collection(id ?? 0),
    queryFn: () => tmdb.getCollection(id!),
    enabled: !!id,
  });
}

export function useCompany(id: number) {
  return useQuery({
    queryKey: catalogKeys.company(id),
    queryFn: () => tmdb.getCompany(id),
    enabled: id > 0,
    staleTime: DAY_MS,
  });
}

export function useInfiniteCompanyTitles(id: number, type: MediaType) {
  return useInfiniteQuery({
    queryKey: catalogKeys.companyTitles(id, type),
    queryFn: ({ pageParam }) => tmdb.getCompanyTitles(id, type, pageParam),
    initialPageParam: 1,
    getNextPageParam: nextPage,
    enabled: id > 0,
  });
}

export function useOmdbRatings(imdbId: string | undefined) {
  return useQuery({
    queryKey: catalogKeys.omdbRatings(imdbId ?? ''),
    queryFn: () => getOmdbRatings(imdbId!),
    enabled: !!imdbId,
  });
}

export function useTitleImages(id: number, type: MediaType) {
  return useQuery({
    queryKey: catalogKeys.images(id, type),
    queryFn: () => tmdb.getImages(id, type),
    staleTime: DAY_MS,
  });
}

export function usePersonCredits(id: number) {
  return useQuery({
    queryKey: catalogKeys.personCredits(id),
    queryFn: () => tmdb.getPersonCredits(id),
    enabled: id > 0,
  });
}

/** Only the person query can fail the page; external ids and photos fall back to nothing. */
export function usePersonProfile(id: number) {
  const person = useQuery({ queryKey: catalogKeys.person(id), queryFn: () => tmdb.getPerson(id) });
  const credits = usePersonCredits(id);
  const externalIds = useQuery({
    queryKey: catalogKeys.personExternalIds(id),
    queryFn: () => tmdb.getPersonExternalIds(id).catch(() => null),
    staleTime: DAY_MS,
  });
  const images = useQuery({
    queryKey: catalogKeys.personImages(id),
    queryFn: () => tmdb.getPersonImages(id).catch(() => []),
    staleTime: DAY_MS,
  });
  return {
    person: person.data,
    credits: credits.data ?? [],
    externalIds: externalIds.data ?? null,
    images: images.data ?? [],
    isLoading: person.isLoading,
    isError: person.isError,
    retry: () => void Promise.all([person.refetch(), credits.refetch()]),
  };
}
