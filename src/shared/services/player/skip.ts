/** Skippable parts of a video and when to offer the next episode, following NuvioMobile's rules. */

import type { Chapter } from './chapters.ts';

export type SegmentType = 'intro' | 'recap' | 'outro';
export type Segment = { type: SegmentType; start: number; end: number };

type Times = { start_sec?: number | null; end_sec?: number | null } | null | undefined;
export type IntroDbResponse = { intro?: Times; recap?: Times; outro?: Times };

export function introDbSegments(response: IntroDbResponse): Segment[] {
  const found: Segment[] = [];
  for (const type of ['intro', 'recap', 'outro'] as const) {
    const { start_sec: start, end_sec: end } = response[type] ?? {};
    if (typeof start === 'number' && typeof end === 'number' && start >= 0 && end > start) found.push({ type, start, end });
  }
  return found;
}

const CHAPTER_TITLES: [SegmentType, RegExp][] = [
  ['recap', /^(recap|previously)\b/i],
  ['intro', /^(intro|opening|op|title sequence|opening credits)(\s*\d+)?$/i],
  ['outro', /^(outro|ending|ed|credits|end credits|closing credits)(\s*\d+)?$/i],
];

/** Chapters whose names say what they are. */
export function chapterSegments(chapters: Chapter[], duration: number): Segment[] {
  return chapters.flatMap((chapter, i) => {
    const type = CHAPTER_TITLES.find(([, pattern]) => pattern.test(chapter.title.trim()))?.[0];
    const end = chapters[i + 1]?.start ?? duration;
    return type && end > chapter.start ? [{ type, start: chapter.start, end }] : [];
  });
}

/** One of each kind, the first list winning. */
export function mergeSegments(...lists: Segment[][]): Segment[] {
  const chosen = new Map<SegmentType, Segment>();
  for (const segment of lists.flat()) if (!chosen.has(segment.type)) chosen.set(segment.type, segment);
  return [...chosen.values()];
}

export const activeSegment = (segments: Segment[], position: number): Segment | null =>
  segments.find((s) => position >= s.start && position < s.end - 1) ?? null;

/** Credits that stop this long before the end have a scene after them. */
const POST_CREDITS_GAP = 5;

export const hasPostCredits = (segment: Segment, duration: number) =>
  segment.type === 'outro' && duration - segment.end > POST_CREDITS_GAP;

export function skipLabel(segment: Segment, duration: number): string {
  if (segment.type === 'intro') return 'Skip Intro';
  if (segment.type === 'recap') return 'Skip Recap';
  return hasPostCredits(segment, duration) ? 'Skip to post-credits' : 'Skip Outro';
}

/** Shorter videos are placeholders or error clips, which must not lead on to the next episode. */
const MIN_DURATION = 120;
const NEXT_AT_FRACTION = 0.99;

/** Whether the next episode card is due: at the credits, or else at 99%. Never over a post-credits scene. */
export function nextEpisodeDue(position: number, duration: number, segments: Segment[]): boolean {
  if (duration < MIN_DURATION) return false;
  const outro = segments.find((s) => s.type === 'outro' && s.start < duration);
  if (outro && !hasPostCredits(outro, duration)) return position >= outro.start;
  return position >= duration * NEXT_AT_FRACTION;
}
