import type { StreamSource } from '../sources/types.ts';

/** Files smaller than this (when size is reported) are unusable stubs or error pages. */
export const MIN_DOWNLOAD_SIZE_BYTES = 1024 * 1024;

export type DownloadQualityOption = {
  /** String key for React lists and dialogs (e.g. "2160", "1080", "unknown"). */
  key: string;
  /** Numeric height in pixels, or 0 for unknown quality. */
  quality: number;
  /** Short display label (e.g. "4K", "1080p", "Standard"). */
  label: string;
  /** Optional compact secondary info (e.g. "H264 · 1.4 GB" or "1.4 GB · FILE"). */
  detail: string;
  /** How many downloadable sources offer this quality. */
  count: number;
  /** Best/fastest downloadable source for this quality. */
  source: StreamSource;
};

/** 2160 reads as 4K, other heights as "1080p", and unknown as "Standard". */
export function formatQualityLabel(quality?: number): string {
  if (!quality || quality <= 0) return 'Standard';
  return quality >= 2160 ? '4K' : `${quality}p`;
}

export function formatBytesLabel(bytes?: number): string | null {
  if (!bytes || bytes < MIN_DOWNLOAD_SIZE_BYTES) return null;
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2).replace(/\.00$/, '.0')} GB`;
  return `${Math.round(bytes / 1024 ** 2)} MB`;
}

const AUDIO_PATTERNS: readonly (readonly [RegExp, string])[] = [
  [/\bhindi\s*dub(?:bed)?\b/i, 'Hindi dub'],
  [/\bdual\s*audio\b/i, 'Dual Audio'],
  [/\bmulti[\s-]?(?:audio|lang(?:uage)?)\b/i, 'Multi Audio'],
  [/\bbengali\b|\bbangla\b/i, 'Bengali'],
  [/\bhindi\b/i, 'Hindi'],
  [/\btamil\b/i, 'Tamil'],
  [/\btelugu\b/i, 'Telugu'],
  [/\bmalayalam\b/i, 'Malayalam'],
  [/\bkannada\b/i, 'Kannada'],
  [/\benglish\b|\beng\b/i, 'English'],
  [/\bkorean\b|\bkor\b/i, 'Korean'],
  [/\bjapanese\b|\bjpn\b/i, 'Japanese'],
  [/\bspanish\b|\blatino\b/i, 'Spanish'],
  [/\bfrench\b/i, 'French'],
  [/\bgerman\b/i, 'German'],
  [/\bdub(?:bed)?\b/i, 'Dubbed'],
  [/\bsub(?:bed)?\b/i, 'Subbed'],
];

/** Extracts a readable audio track label from source title/provider metadata. */
export function extractAudioLabel(source: StreamSource): string {
  const text = `${source.title ?? ''} ${source.provider ?? ''}`;
  for (const [pattern, label] of AUDIO_PATTERNS) {
    if (pattern.test(text)) return label;
  }
  return 'Default';
}

/** Extracts a compact codec label (e.g. H264, H265, AV1) when present in source metadata. */
export function extractCodecLabel(source: StreamSource): string | null {
  const text = `${source.title ?? ''} ${source.url}`;
  if (/\b(?:hevc|h\.?265|x265)\b/i.test(text)) return 'H265';
  if (/\b(?:avc|h\.?264|x264)\b/i.test(text)) return 'H264';
  if (/\bav1\b/i.test(text)) return 'AV1';
  if (/\bvp9\b/i.test(text)) return 'VP9';
  return null;
}

const isDownloadable = (source: StreamSource) => {
  if (!source.downloadable || source.drm || source.type === 'torrent') return false;
  // Filter out broken/stub responses reporting only a few bytes or KB.
  if (typeof source.sizeBytes === 'number' && source.sizeBytes > 0 && source.sizeBytes < MIN_DOWNLOAD_SIZE_BYTES) {
    return false;
  }
  return true;
};

const UNKNOWN_LATENCY_MS = 60_000;

/** Lists unique audio labels available across usable downloadable sources. */
export function buildAudioOptions(sources: StreamSource[]): string[] {
  const set = new Set<string>();
  for (const source of sources) {
    if (!isDownloadable(source)) continue;
    set.add(extractAudioLabel(source));
  }
  if (set.size === 0) return [];
  const hasDefault = set.delete('Default');
  const sorted = [...set].sort((a, b) => a.localeCompare(b));
  if (hasDefault) sorted.push('Default');
  return sorted;
}

/**
 * Groups downloadable streams by quality, picking the fastest/best source for each tier.
 * Filters out tiny/unusable files whose reported size is below `MIN_DOWNLOAD_SIZE_BYTES`.
 * Sorted from highest quality down to Standard.
 */
export function buildDownloadQualityOptions(
  sources: StreamSource[],
  latencies: Readonly<Record<string, number>> = {},
  audio?: string | null,
): DownloadQualityOption[] {
  const buckets = new Map<number, StreamSource[]>();
  for (const source of sources) {
    if (!isDownloadable(source)) continue;
    if (audio && extractAudioLabel(source) !== audio) continue;
    const height = source.quality && source.quality > 0 ? source.quality : 0;
    const list = buckets.get(height);
    if (list) list.push(source);
    else buckets.set(height, [source]);
  }

  const latencyOf = (s: StreamSource) => {
    const key = s.providerId ?? s.pluginId;
    const ms = latencies[key];
    return typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 ? ms : UNKNOWN_LATENCY_MS;
  };
  const typeScore = (s: StreamSource) => (s.type === 'file' ? 2 : s.type === 'hls' || s.type === 'dash' ? 1 : 0);

  return [...buckets.entries()]
    .sort(([a], [b]) => b - a)
    .map(([quality, list]) => {
      const best = [...list].sort((a, b) => {
        const speedDiff = latencyOf(a) - latencyOf(b);
        if (speedDiff !== 0) return speedDiff;
        const typeDiff = typeScore(b) - typeScore(a);
        if (typeDiff !== 0) return typeDiff;
        return (b.sizeBytes ? 1 : 0) - (a.sizeBytes ? 1 : 0);
      })[0]!;
      const label = formatQualityLabel(quality);
      const codec = extractCodecLabel(best);
      const size = formatBytesLabel(best.sizeBytes);
      const typeLabel = !codec && !size && best.type !== 'unknown' ? best.type.toUpperCase() : null;
      const detail = [codec, size, typeLabel].filter(Boolean).join(' · ');
      return {
        key: quality > 0 ? String(quality) : 'unknown',
        quality,
        label,
        detail,
        count: list.length,
        source: best,
      };
    });
}
