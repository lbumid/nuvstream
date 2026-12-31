import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import type { CatalogItem, MediaType } from './catalog.types';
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

export function useSection(id: SectionId, type: MediaType) {
  return useQuery({ queryKey: [...catalogKeys.section(id, type), 1], queryFn: () => SECTIONS[id](type, 1) });
}

export function useInfiniteSection(id: SectionId, type: MediaType) {
  return useInfiniteQuery({
    queryKey: catalogKeys.section(id, type),
    queryFn: ({ pageParam }) => SECTIONS[id](type, pageParam),
    initialPageParam: 1,
    getNextPageParam: nextPage,
  });
}

export function useInfiniteSearch(query: string) {
  const trimmed = query.trim();
  return useInfiniteQuery({
    queryKey: catalogKeys.infiniteSearch(trimmed),
    queryFn: ({ pageParam }) => tmdb.search(trimmed, pageParam),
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
