/** Skip times for anime from AniSkip and Anime-Skip, following NuvioMobile's rules. */

import type { Segment, SegmentType } from './skip.ts';

export type AniListMedia = {
  id: number;
  idMal: number | null;
  format: string | null;
  episodes: number | null;
  title: { romaji?: string | null; english?: string | null };
};

const plain = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The title without "Season 2", "2nd Season", "II" or a final "2", and the season that names. */
export function splitSeason(title: string): { name: string; season: number } {
  const text = plain(title);
  const patterns: [RegExp, (match: string) => number][] = [
    [/ season (\d+)$/, Number],
    [/ (\d+)(?:st|nd|rd|th) season$/, Number],
    [/ (ii|iii|iv)$/, (roman) => ({ ii: 2, iii: 3, iv: 4 })[roman]!],
    [/ ([2-9])$/, Number],
  ];
  for (const [pattern, read] of patterns) {
    const match = text.match(pattern);
    if (match) return { name: text.slice(0, match.index), season: read(match[1]!) };
  }
  return { name: text, season: 1 };
}

/**
 * The AniList entry for a season of a show, or for a movie when `season` is null. AniList keeps each season
 * apart, so only an entry naming both the title and the season counts: wrong times are worse than none.
 */
export function pickAnime(found: AniListMedia[], titles: string[], season: number | null, episode: number): AniListMedia | null {
  const wanted = new Set(titles.map(plain));
  return (
    found.find((media) => {
      if ((media.format === 'MOVIE') !== (season === null)) return false;
      if (media.episodes && episode > media.episodes) return false;
      return [media.title.english, media.title.romaji].some((title) => {
        if (!title) return false;
        if (season === null || (season === 1 && wanted.has(plain(title)))) return wanted.has(plain(title));
        const split = splitSeason(title);
        return split.season === season && wanted.has(split.name);
      });
    }) ?? null
  );
}

export type AniSkipResponse = {
  found?: boolean;
  results?: { skipType: string; interval: { startTime: number; endTime: number } }[];
};

const ANISKIP_TYPES: Record<string, SegmentType> = { op: 'intro', 'mixed-op': 'intro', ed: 'outro', 'mixed-ed': 'outro', recap: 'recap' };

export function aniSkipSegments(response: AniSkipResponse): Segment[] {
  return (response.results ?? []).flatMap(({ skipType, interval }) => {
    const type = ANISKIP_TYPES[skipType];
    return type && interval.endTime > interval.startTime ? [{ type, start: interval.startTime, end: interval.endTime }] : [];
  });
}

export type AnimeSkipEpisode = {
  number: string | null;
  baseDuration: number | null;
  timestamps: { at: number; type: { name: string } }[] | null;
};

const ANIME_SKIP_TYPES: Record<string, SegmentType> = {
  intro: 'intro',
  'new intro': 'intro',
  'mixed intro': 'intro',
  credits: 'outro',
  'new credits': 'outro',
  'mixed credits': 'outro',
  recap: 'recap',
};

/**
 * Anime-Skip only says where a part starts, so each ends where the next begins. The last one has no known
 * end: only credits in the second half may run to the end of the episode.
 */
function episodeSegments({ timestamps, baseDuration }: AnimeSkipEpisode): Segment[] {
  const sorted = [...(timestamps ?? [])].sort((a, b) => a.at - b.at);
  return sorted.flatMap(({ at, type: { name } }, i) => {
    const type = ANIME_SKIP_TYPES[name.toLowerCase()];
    const next = sorted[i + 1]?.at;
    const open = type === 'outro' && baseDuration && at >= baseDuration / 2 ? baseDuration : null;
    const end = next ?? open;
    return type && end && end > at ? [{ type, start: at, end }] : [];
  });
}

/** Several people may have timed an episode. The entry that names the most parts wins. */
export function animeSkipSegments(episodes: AnimeSkipEpisode[], episode: number): Segment[] {
  const kinds = (segments: Segment[]) => new Set(segments.map((s) => s.type)).size;
  return episodes
    .filter((entry) => Number(entry.number) === episode)
    .map(episodeSegments)
    .sort((a, b) => kinds(b) - kinds(a) || b.length - a.length)[0] ?? [];
}
