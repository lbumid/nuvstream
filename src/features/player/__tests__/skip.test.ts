import assert from 'node:assert/strict';
import test from 'node:test';

import { DEFAULT_PREFERENCES, parsePreferences } from '../preferences.ts';
import { activeSegment, chapterSegments, introDbSegments, mergeSegments, nextEpisodeDue, type Segment, skipLabel } from '../skip.ts';

const outro = (start: number, end: number): Segment => ({ type: 'outro', start, end });

test('reads IntroDB times and drops broken ones', () => {
  assert.deepEqual(
    introDbSegments({ intro: { start_sec: 10, end_sec: 40 }, recap: null, outro: { start_sec: 90, end_sec: 80 } }),
    [{ type: 'intro', start: 10, end: 40 }],
  );
});

test('named chapters become segments, ending at the next chapter', () => {
  const chapters = [
    { start: 0, title: 'Recap' },
    { start: 30, title: 'Opening' },
    { start: 120, title: 'The edge of town' },
    { start: 1300, title: 'End Credits' },
  ];
  assert.deepEqual(chapterSegments(chapters, 1400), [
    { type: 'recap', start: 0, end: 30 },
    { type: 'intro', start: 30, end: 120 },
    outro(1300, 1400),
  ]);
});

test('the first list wins and the active segment ends a second early', () => {
  const merged = mergeSegments([{ type: 'intro', start: 5, end: 20 }], [{ type: 'intro', start: 0, end: 30 }, outro(90, 100)]);
  assert.equal(merged.length, 2);
  assert.equal(activeSegment(merged, 6)?.end, 20);
  assert.equal(activeSegment(merged, 19.5), null);
});

test('labels credits that have a scene after them', () => {
  assert.equal(skipLabel(outro(900, 960), 1000), 'Skip to post-credits');
  assert.equal(skipLabel(outro(900, 998), 1000), 'Skip Outro');
});

test('the next episode is due at the credits, or else at 99%', () => {
  assert.equal(nextEpisodeDue(900, 1000, [outro(900, 1000)]), true);
  assert.equal(nextEpisodeDue(900, 1000, [outro(900, 960)]), false);
  assert.equal(nextEpisodeDue(990, 1000, [outro(900, 960)]), true);
  assert.equal(nextEpisodeDue(989, 1000, []), false);
  assert.equal(nextEpisodeDue(60, 60, []), false);
});

test('broken or partial preferences fall back to defaults', () => {
  assert.deepEqual(parsePreferences('not json'), DEFAULT_PREFERENCES);
  const parsed = parsePreferences('{"gestures":false,"holdSpeed":"fast"}');
  assert.equal(parsed.gestures, false);
  assert.equal(parsed.holdSpeed, 2);
});
