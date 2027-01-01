/** The show behind an episode, so the player can list and switch episodes. */

import { addonMediaKey } from '../addons/catalog.ts';
import type { AddonVideo } from '../addons/meta.ts';
import type { CloudstreamEpisode, MediaRef } from '../sources/types.ts';

export type SeriesContext =
  | {
      kind: 'tmdb';
      show: { id: number; title: string; year: number | null; alternativeTitles: string[] };
      seasons: { number: number; name: string }[];
      season: number;
      episode: number;
    }
  | { kind: 'cloudstream'; pluginId: string; provider: string; scope?: string; episodes: CloudstreamEpisode[]; data: string }
  | AddonSeries;

export type AddonSeries = {
  kind: 'addon';
  addonId: string;
  type: string;
  metaId: string;
  videos: AddonVideo[];
  videoId: string;
};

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
  if (series.kind === 'addon') return item.ref.kind === 'addon' ? { ...series, videoId: item.ref.id } : series;
  return item.ref.kind === 'cloudstream' ? { ...series, data: item.ref.data } : series;
}

/** What plays one video of an add-on's title, and where its progress is kept. */
export function addonPlayable(title: Pick<AddonSeries, 'addonId' | 'type' | 'metaId'>, videoId: string) {
  const { addonId, type, metaId } = title;
  return {
    ref: { kind: 'addon' as const, addonId, type, id: videoId, metaId },
    resumeKey: `${addonMediaKey(addonId, type, metaId)}:${videoId}`,
  };
}

export function addonEpisodes(series: AddonSeries): EpisodeItem[] {
  return series.videos.map((video, index) => {
    const episode = video.episode ?? index + 1;
    const { ref, resumeKey } = addonPlayable(series, video.id);
    return {
      key: video.id,
      label: video.title || `Episode ${episode}`,
      description: '',
      imageUrl: video.thumbnail,
      current: video.id === series.videoId,
      season: video.season,
      episode,
      name: video.title || null,
      ref: { ...ref, season: video.season ?? 1, episode },
      resumeKey,
    };
  });
}
