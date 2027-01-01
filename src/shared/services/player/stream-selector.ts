import type { StreamSource } from '../sources/types.ts';

export const QUALITY_OPTIONS = [
  ['auto', 'Best'],
  ['2160', '4K'],
  ['1080', '1080p'],
  ['720', '720p'],
  ['480', '480p'],
] as const;

/** Parses the stored preferred quality setting; null means unrestricted ("Best"). */
export function parsePreferredQuality(preferred: string): number | null {
  if (!preferred || preferred === 'auto') return null;
  const num = Number(preferred);
  return Number.isFinite(num) && num > 0 ? num : null;
}

const UNKNOWN_LATENCY_MS = 60_000;

function streamTypeRank(type: StreamSource['type']): number {
  if (type === 'file') return 2;
  if (type === 'hls' || type === 'dash') return 2;
  if (type === 'unknown') return 1;
  return 0;
}

function compareQuality(
  aHeight: number,
  bHeight: number,
  target: number | null,
): number {
  if (target === null) {
    // Best available: highest known resolution first, unknown last.
    return bHeight - aHeight;
  }

  // Exact match (3) > highest below target (2) > unknown adaptive (1) > smallest overshoot above target (0).
  const tier = (h: number) => {
    if (h === target) return 3;
    if (h > 0 && h < target) return 2;
    if (h === 0) return 1;
    return 0;
  };
  const tierDiff = tier(bHeight) - tier(aHeight);
  if (tierDiff !== 0) return tierDiff;
  if (tier(aHeight) === 2) return bHeight - aHeight;
  if (tier(aHeight) === 0) return aHeight - bHeight;
  return 0;
}

/**
 * Ranks sources for direct playback: non-torrent first, then best match for the user's preferred
 * stream quality, then known playable format, then fastest provider response latency.
 */
export function rankSourcesForPlay(
  sources: StreamSource[],
  preferredQuality = 'auto',
  latencies: Readonly<Record<string, number>> = {},
): StreamSource[] {
  const target = parsePreferredQuality(preferredQuality);
  const latencyOf = (s: StreamSource) => {
    const key = s.providerId ?? s.pluginId;
    const ms = latencies[key];
    return typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 ? ms : UNKNOWN_LATENCY_MS;
  };

  return [...sources].sort((a, b) => {
    // Non-torrent always precedes torrent (torrents require consent and slow peer startup).
    const torrentDiff = (a.type === 'torrent' ? 0 : 1) - (b.type === 'torrent' ? 0 : 1);
    if (torrentDiff !== 0) return -torrentDiff;

    const qualityDiff = compareQuality(a.quality ?? 0, b.quality ?? 0, target);
    if (qualityDiff !== 0) return qualityDiff;

    const typeDiff = streamTypeRank(b.type) - streamTypeRank(a.type);
    if (typeDiff !== 0) return typeDiff;

    return latencyOf(a) - latencyOf(b);
  });
}

/** Picks the single best stream according to preferred quality and speed. */
export function pickBestStream(
  sources: StreamSource[],
  preferredQuality = 'auto',
  latencies: Readonly<Record<string, number>> = {},
): StreamSource | null {
  return rankSourcesForPlay(sources, preferredQuality, latencies)[0] ?? null;
}

/** True when `sources` contains a fast non-torrent stream matching the user's preferred quality target. */
export function hasPreferredMatch(sources: StreamSource[], preferredQuality = 'auto'): boolean {
  const target = parsePreferredQuality(preferredQuality);
  if (target === null) return false;
  return sources.some((s) => s.type !== 'torrent' && (s.quality ?? 0) === target);
}
