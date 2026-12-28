/** Lines a subtitle file up with the subtitles inside the video, by when their lines start. */

import type { Cue } from './subtitles.ts';

/** Fewer lines than this can match by chance. */
export const MIN_LINES = 8;
const MAX_OFFSET = 120;
const BIN = 0.1;
const TOLERANCE = 0.25;
/** The share of the video's lines that must find a partner. */
const MIN_SHARE = 0.6;
/** How much better the best offset must be than any other. */
const MARGIN = 1.25;

function nearest(starts: number[], time: number): number {
  let low = 0;
  let high = starts.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (starts[middle]! < time) low = middle + 1;
    else high = middle;
  }
  const after = starts[low] ?? Infinity;
  const before = starts[low - 1] ?? -Infinity;
  return after - time < time - before ? after : before;
}

function offsetFor(starts: number[], times: number[]): { offset: number; share: number } | null {
  const bins = new Map<number, number>();
  for (const time of times) {
    for (const start of starts) {
      const offset = time - start;
      if (Math.abs(offset) > MAX_OFFSET) continue;
      const bin = Math.round(offset / BIN);
      bins.set(bin, (bins.get(bin) ?? 0) + 1);
    }
  }
  // A match may fall on either side of a bin's edge.
  const votes = [...bins.keys()].map((bin) => ({
    bin,
    count: (bins.get(bin - 1) ?? 0) + bins.get(bin)! + (bins.get(bin + 1) ?? 0),
  }));
  const best = votes.reduce((a, b) => (b.count > a.count ? b : a), { bin: 0, count: 0 });
  const rival = votes.filter(({ bin }) => Math.abs(bin - best.bin) * BIN > 1).reduce((most, { count }) => Math.max(most, count), 0);
  if (best.count < rival * MARGIN) return null;

  const rough = best.bin * BIN;
  const errors = times.map((time) => time - rough - nearest(starts, time - rough)).filter((error) => Math.abs(error) <= TOLERANCE);
  if (errors.length < MIN_LINES) return null;
  const middle = errors.sort((a, b) => a - b)[errors.length >> 1]!;
  return { offset: rough + middle, share: errors.length / times.length };
}

/**
 * Seconds to delay `cues` by, or null when no offset clearly fits. `tracks` holds the start times of each
 * text track read from the video so far.
 */
export function findSubtitleDelay(cues: Cue[], tracks: number[][]): number | null {
  const starts = cues.map((cue) => cue.start);
  let best: { offset: number; share: number } | null = null;
  for (const times of tracks) {
    if (times.length < MIN_LINES) continue;
    const found = offsetFor(starts, times);
    if (found && found.share >= MIN_SHARE && found.share > (best?.share ?? 0)) best = found;
  }
  return best && Math.round(best.offset * 100) / 100;
}
