import type { CloudstreamEpisode, CloudstreamSearchItem } from '../sources/types.ts';
import type { TmdbMediaType } from '../metadata/types.ts';
import { preferredDub } from './dub.ts';

export type MatchQuery = {
  id: number;
  mediaType: TmdbMediaType;
  title: string;
  year: number | null;
  alternativeTitles?: string[];
};

export type MatchOutcome =
  | { kind: 'match'; candidate: CloudstreamSearchItem }
  | { kind: 'possible'; candidates: CloudstreamSearchItem[]; reason: string }
  | { kind: 'none' };

/**
 * Normalizes a title for comparison: lowercase, strip diacritics, remove punctuation,
 * collapse whitespace (SPEC section 7).
 */
export function normalizeTitle(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeCloudstreamType(rawType: string | null | undefined): TmdbMediaType | null {
  if (!rawType) return null;
  const lower = rawType.toLowerCase();
  if (
    lower.includes('movie') ||
    lower.includes('film') ||
    lower === 'animemovie' ||
    lower === 'documentary'
  ) {
    return 'movie';
  }
  if (
    lower.includes('tv') ||
    lower.includes('series') ||
    lower.includes('anime') ||
    lower.includes('ova') ||
    lower.includes('cartoon') ||
    lower.includes('show')
  ) {
    return 'tv';
  }
  return null;
}

/**
 * Matches a TMDB title against CloudStream search candidates using SPEC section 7 rules:
 * - `match`: title (or alternative title), type, and year all agree, with one candidate.
 * - `possible`: title & type agree, but year is missing, off by 1, or multiple candidates match.
 * - `none`: anything else.
 */
export function matchTitleToCandidates(
  query: MatchQuery,
  candidates: CloudstreamSearchItem[],
): MatchOutcome {
  const targetTitles = new Set<string>();
  const primary = normalizeTitle(query.title);
  if (primary) targetTitles.add(primary);
  for (const alt of query.alternativeTitles ?? []) {
    const norm = normalizeTitle(alt);
    if (norm) targetTitles.add(norm);
  }
  if (targetTitles.size === 0 || candidates.length === 0) {
    return { kind: 'none' };
  }

  const exactMatches: CloudstreamSearchItem[] = [];
  const possibleMatches: CloudstreamSearchItem[] = [];

  for (const candidate of candidates) {
    const candTitle = normalizeTitle(candidate.name);
    if (!candTitle || !targetTitles.has(candTitle)) continue;

    const candType = normalizeCloudstreamType(candidate.type);
    if (candType !== null && candType !== query.mediaType) continue;
    // If candidate type is unknown, never auto-match — only surface as possible.
    if (candType === null) {
      possibleMatches.push(candidate);
      continue;
    }

    if (query.year === null || candidate.year === null) {
      possibleMatches.push(candidate);
      continue;
    }

    const yearDiff = Math.abs(query.year - candidate.year);
    if (yearDiff === 0) {
      exactMatches.push(candidate);
    } else if (yearDiff === 1) {
      possibleMatches.push(candidate);
    }
  }

  if (exactMatches.length === 1 && possibleMatches.length === 0) {
    return { kind: 'match', candidate: exactMatches[0]! };
  }
  if (exactMatches.length === 1 && possibleMatches.length > 0) {
    return {
      kind: 'possible',
      candidates: [...exactMatches, ...possibleMatches],
      reason: 'Multiple candidates match this title',
    };
  }
  if (exactMatches.length > 1) {
    return {
      kind: 'possible',
      candidates: exactMatches,
      reason: 'Multiple exact candidates match this title',
    };
  }
  if (possibleMatches.length > 0) {
    return {
      kind: 'possible',
      candidates: possibleMatches,
      reason: 'Title matches but year is missing, off by one, or type is unspecified',
    };
  }
  return { kind: 'none' };
}

/** Matches a TMDB (season, episode) pair against CloudStream episodes (SPEC section 7). */
export function matchEpisode(
  season: number,
  episode: number,
  episodes: CloudstreamEpisode[],
): { kind: 'match'; episode: CloudstreamEpisode } | { kind: 'ask'; episodes: CloudstreamEpisode[] } {
  const exact = episodes.filter((ep) => ep.season === season && ep.episode === episode);
  const preferred = preferredDub(exact);
  if (preferred) {
    return { kind: 'match', episode: preferred };
  }
  // If provider omits season numbers on single-season shows, only ask rather than guess.
  const sameNumber = episodes.filter((ep) => ep.episode === episode);
  return { kind: 'ask', episodes: exact.length > 1 ? exact : sameNumber.length > 0 ? sameNumber : episodes };
}
