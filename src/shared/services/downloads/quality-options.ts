import type { StreamSource } from '../sources/types.ts';

export type DownloadQualityOption = {
  /** String key for React lists and dialogs (e.g. "2160", "1080", "unknown"). */
  key: string;
  /** Numeric height in pixels, or 0 for unknown quality. */
  quality: number;
  /** Short display label (e.g. "4K", "1080p", "Standard"). */
  label: string;
  /** Optional compact secondary info (e.g. "1.4 GB · HLS"). */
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
  if (!bytes || bytes <= 0) return null;
  return bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;
}

const isDownloadable = (source: StreamSource) =>
  source.downloadable && !source.drm && source.type !== 'torrent';

const UNKNOWN_LATENCY_MS = 60_000;

/**
 * Groups downloadable streams by quality, picking the fastest/best source for each tier.
 * Sorted from highest quality down to Standard.
 */
export function buildDownloadQualityOptions(
  sources: StreamSource[],
  latencies: Readonly<Record<string, number>> = {},
): DownloadQualityOption[] {
  const buckets = new Map<number, StreamSource[]>();
  for (const source of sources) {
    if (!isDownloadable(source)) continue;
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
      const typeLabel = best.type === 'unknown' ? null : best.type.toUpperCase();
      const detail = [formatBytesLabel(best.sizeBytes), typeLabel].filter(Boolean).join(' · ');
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
