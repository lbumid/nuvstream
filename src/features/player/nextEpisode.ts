/** Which episode follows the one playing, and which of its sources to start. */

import type { StreamSource } from '../sources/types.ts';

/** The episode after the current one, going by season and episode number. */
export function episodeAfter<T extends { current: boolean; season: number | null; episode: number }>(episodes: T[]): T | null {
  const ordered = [...episodes].sort((a, b) => (a.season ?? 1) - (b.season ?? 1) || a.episode - b.episode);
  const at = ordered.findIndex((item) => item.current);
  return at < 0 ? null : (ordered[at + 1] ?? null);
}

/** Best first: the provider already in use, then quality. */
export function rankSources(sources: StreamSource[], provider: string): StreamSource[] {
  const same = (source: StreamSource) => (source.provider === provider ? 1 : 0);
  return [...sources].sort((a, b) => same(b) - same(a) || (b.quality ?? 0) - (a.quality ?? 0));
}
