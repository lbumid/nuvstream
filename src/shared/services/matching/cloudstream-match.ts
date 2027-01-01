import type {
  CloudstreamLoadResponse,
  CloudstreamSearchItem,
} from '../sources/types.ts';
import { preferredDub } from './dub.ts';
import { type MatchQuery, matchEpisode, matchTitleToCandidates, normalizeCloudstreamType } from './matcher.ts';

export type CloudstreamTarget = MatchQuery & { season?: number; episode?: number };

/** Provider titles often carry extras, such as "Name (2024) {Hindi} Season 2 720p". */
export function parseProviderTitle(raw: string): { title: string; year: number | null; season: number | null } {
  const year = raw.match(/[([{]\s*((?:19|20)\d\d)\b/)?.[1];
  const season = raw.match(/\bseason\s*0*(\d{1,2})\b|\bS0*(\d{1,2})\b/i);
  const title = raw
    .replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, ' ')
    .replace(/\b(season\s*\d+|S\d{1,2})\b.*$/i, ' ')
    .replace(/\b(480p|720p|1080p|2160p|4k|hdrip|web-?dl|web-?rip|bluray|dual audio|multi audio|hindi dubbed)\b.*$/i, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[\s:|-]+$/, '')
    .trim();
  return {
    title: title || raw,
    year: year ? Number(year) : null,
    season: season ? Number(season[1] ?? season[2]) : null,
  };
}

/** Search results worth opening, best first. */
export function rankCandidates(query: CloudstreamTarget, items: CloudstreamSearchItem[]): CloudstreamSearchItem[] {
  const originals = new Map<CloudstreamSearchItem, CloudstreamSearchItem>();
  const cleaned = items.flatMap((item) => {
    const parsed = parseProviderTitle(item.name);
    // A listing for another season cannot contain the wanted episode.
    if (query.season !== undefined && parsed.season !== null && parsed.season !== query.season) return [];
    const copy = {
      ...item,
      name: parsed.title,
      // A season's own year differs from the year the show started.
      year: parsed.season !== null ? null : (item.year ?? parsed.year),
    };
    originals.set(copy, item);
    return [copy];
  });
  const outcome = matchTitleToCandidates(query, cleaned);
  const found = outcome.kind === 'match' ? [outcome.candidate] : outcome.kind === 'possible' ? outcome.candidates : [];
  return found.slice(0, 3).map((c) => originals.get(c)!);
}

/** The value to pass to `loadLinks`, or null when the loaded page is not the wanted title or episode. */
export function linkData(
  query: CloudstreamTarget,
  item: CloudstreamSearchItem,
  loaded: CloudstreamLoadResponse,
): string | null {
  const listing = parseProviderTitle(item.name);
  const otherYear =
    listing.season === null && query.year !== null && loaded.year !== null && Math.abs(query.year - loaded.year) > 1;
  if (otherYear) return null;
  if (query.mediaType === 'movie') {
    if (loaded.episodes.length === 0) return loaded.dataUrl;
    // An anime film is listed as one episode for each dub.
    const [first] = loaded.episodes;
    const isFilm =
      normalizeCloudstreamType(loaded.type) === 'movie' &&
      loaded.episodes.every((e) => e.dub && e.season === first!.season && e.episode === first!.episode);
    return isFilm ? (preferredDub(loaded.episodes)?.data ?? null) : null;
  }
  if (query.season === undefined || query.episode === undefined) return null;
  const result = matchEpisode(query.season, query.episode, loaded.episodes);
  if (result.kind === 'match') return result.episode.data;
  // Some providers give no season numbers when a listing holds only one season.
  const onlySeason = listing.season === query.season || query.season === 1;
  const numbered = loaded.episodes.filter((e) => e.episode === query.episode);
  return onlySeason && loaded.episodes.every((e) => e.season === null)
    ? (preferredDub(numbered)?.data ?? null)
    : null;
}
