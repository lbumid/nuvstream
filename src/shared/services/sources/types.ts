import type { Origin } from '../plugins/types.ts';
import type { TorrentInfo } from '../torrent/magnet.ts';

export type StreamType = 'file' | 'hls' | 'dash' | 'torrent' | 'unknown';

export type SubtitleTrack = {
  url: string;
  language: string;
  headers?: Record<string, string>;
  /** The add-on it came from, when not from the source. */
  addon?: string;
};

/** Where a source came from. Add-ons are not plugins, so `Origin` leaves them out. */
export type SourceOrigin = Origin | 'addon';

export type StreamSource = {
  id: string;
  origin: SourceOrigin;
  pluginId: string;
  /** Which provider found it, as in `Provider.id`. */
  providerId?: string;
  provider: string;
  title?: string;
  url: string;
  type: StreamType;
  quality?: number;
  sizeBytes?: number;
  headers: Record<string, string>;
  subtitles: SubtitleTrack[];
  drm: boolean;
  /** Keys that open a ClearKey stream, as `kid:key,kid:key` in hex. */
  clearKeys?: string;
  downloadable: boolean;
  /** Set for torrent sources, whose `url` only identifies them. */
  torrent?: TorrentInfo;
};

export type MediaRef =
  | {
      kind: 'tmdb';
      id: number | string; // accepts numeric TMDB ID or IMDb ID ("tt...")
      type: 'movie' | 'tv';
      season?: number;
      episode?: number;
      /** Needed to find the same title in CloudStream extensions. */
      title?: string;
      year?: number | null;
      alternativeTitles?: string[];
    }
  | {
      kind: 'cloudstream';
      pluginId: string;
      provider: string;
      data: string;
      /** The key scope of a provider that is not the extension's first, see `keyScope`. */
      scope?: string;
    }
  | {
      /** A video of a title that only an add-on knows. */
      kind: 'addon';
      addonId: string;
      type: string;
      /** The video's id, and that of the title it belongs to. */
      id: string;
      metaId: string;
      season?: number;
      episode?: number;
    };

export type ProviderStatus =
  | 'waiting'
  | 'searching'
  | 'found'
  | 'empty'
  | 'failed'
  | 'timeout';

export type ProviderState = {
  pluginId: string;
  /** What states and sources are told apart by, as in `Provider.id`. */
  providerId: string;
  provider: string;
  origin: SourceOrigin;
  status: ProviderStatus;
  count: number;
  error?: string;
  /** True when the provider failed due to a robot/Cloudflare verification challenge. */
  requiresVerification?: boolean;
};

export type SourceEvent =
  | { kind: 'provider'; state: ProviderState }
  | { kind: 'source'; source: StreamSource };

export type SourceFilter = {
  origin?: SourceOrigin;
  minQuality?: number;
  types?: StreamType[];
};

export type CloudstreamSearchItem = {
  name: string;
  url: string;
  apiName: string;
  type: string | null;
  posterUrl: string | null;
  year: number | null;
};

export type CloudstreamHomeSection = {
  name: string;
  items: CloudstreamSearchItem[];
};

export type CloudstreamHomeResponse = {
  provider: string;
  hasDownloadSupport: boolean;
  sections: CloudstreamHomeSection[];
};

export type CloudstreamSearchResponse = {
  provider: string;
  hasDownloadSupport: boolean;
  items: CloudstreamSearchItem[];
};

export type CloudstreamEpisode = {
  name: string | null;
  season: number | null;
  episode: number | null;
  data: string;
  posterUrl: string | null;
  description: string | null;
  /** Set on anime pages, which list an episode once for each dub. */
  dub?: 'subbed' | 'dubbed' | null;
};

export type CloudstreamLoadResponse = {
  provider: string;
  hasDownloadSupport: boolean;
  name: string;
  url: string;
  posterUrl: string | null;
  plot: string | null;
  year: number | null;
  type: string;
  dataUrl: string | null;
  episodes: CloudstreamEpisode[];
};

export type CloudstreamRawLink = {
  name: string;
  source: string;
  url: string;
  quality: number;
  type: string;
  headers: Record<string, string>;
  drm?: boolean;
  kid?: string;
  key?: string;
};

export type CloudstreamRawSubtitle = {
  url: string;
  language: string;
  headers?: Record<string, string>;
};

export type CloudstreamLinksResponse = {
  provider: string;
  hasDownloadSupport: boolean;
  links: CloudstreamRawLink[];
  subtitles: CloudstreamRawSubtitle[];
};
