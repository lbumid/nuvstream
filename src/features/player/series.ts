/** The show behind an episode, so the player can list and switch episodes. */

import type { CloudstreamEpisode, MediaRef } from '../sources/types.ts';

export type SeriesContext =
  | {
      kind: 'tmdb';
      show: { id: number; title: string; year: number | null; alternativeTitles: string[] };
      seasons: { number: number; name: string }[];
      season: number;
      episode: number;
    }
  | { kind: 'cloudstream'; pluginId: string; provider: string; episodes: CloudstreamEpisode[]; data: string };

export type EpisodeItem = {
  key: string;
  label: string;
  description: string;
  imageUrl: string | null;
  current: boolean;
  season: number | null;
  episode: number;
  name: string | null;
  ref: MediaRef;
  resumeKey: string;
};

export function episodeLine(item: Pick<EpisodeItem, 'season' | 'episode' | 'name'>): string {
  return [`S${item.season ?? 1} E${item.episode}`, item.name].filter(Boolean).join(' • ');
}

/** The context after moving to another episode. */
export function atEpisode(series: SeriesContext, item: EpisodeItem): SeriesContext {
  if (series.kind === 'tmdb') return { ...series, season: item.season ?? series.season, episode: item.episode };
  return item.ref.kind === 'cloudstream' ? { ...series, data: item.ref.data } : series;
}
