import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { StreamSource } from '../../sources/types.ts';
import { createPlaybackSession } from '../playback-session.ts';
import {
  LONG_STALL_MS,
  STALL_WINDOW_MS,
  addStall,
  fallbackSession,
  lowerQualityIndex,
  sameQualityFasterIndex,
} from '../recovery.ts';

const source = (provider: string, quality?: number, type: StreamSource['type'] = 'file'): StreamSource => ({
  id: `${provider}-${quality}-${type}`,
  origin: 'cloudstream',
  pluginId: provider,
  provider,
  url: `https://example.test/${provider}/${quality}`,
  type,
  quality,
  headers: {},
  subtitles: [],
  drm: false,
  downloadable: true,
});

const session = (sources: StreamSource[], start = 0) => createPlaybackSession('t', 'k', sources, start);

test('a failed source gives way to another provider, at no higher quality if possible', () => {
  const list = [source('A', 1080), source('A', 720), source('B', 2160), source('B', 720), source('C', 1080)];
  const next = fallbackSession(session(list), 42)!;
  assert.equal(next.activeIndex, 4);
  assert.equal(next.positionSeconds, 42);
  assert.deepEqual(next.failedIndices, [0]);
});

test('fallback tries every source once and then stops', () => {
  let current = session([source('A', 1080), source('A', 720), source('B', 480, 'torrent')]);
  const tried = [current.activeIndex];
  for (;;) {
    const next = fallbackSession(current, 0);
    if (!next) break;
    current = next;
    tried.push(current.activeIndex);
  }
  assert.deepEqual(tried, [0, 1, 2]);
});

test('buffering threshold is 5 seconds and prefers a faster same-quality server first', () => {
  assert.equal(LONG_STALL_MS, 5_000);
  const list = [
    source('slow', 1080),
    source('other-slow', 1080),
    source('fast', 1080),
    source('lower', 720),
    source('torrent', 1080, 'torrent'),
  ];
  assert.equal(
    sameQualityFasterIndex(session(list), { slow: 1200, 'other-slow': 800, fast: 180 }),
    2,
  );
  // Once the faster server is marked failed, falls back to the remaining same-quality server.
  const afterFastFailed = { ...session(list, 2), failedIndices: [0, 2] };
  assert.equal(sameQualityFasterIndex(afterFastFailed, { 'other-slow': 800 }), 1);
  // Returns null when no same-quality non-torrent server remains.
  const onlyLowerLeft = { ...session(list, 1), failedIndices: [0, 2] };
  assert.equal(sameQualityFasterIndex(onlyLowerLeft), null);
});

test('a slow network goes one quality down, staying with the provider', () => {
  const list = [source('A', 1080), source('B', 720), source('A', 480), source('A', 360)];
  assert.equal(lowerQualityIndex(session(list)), 2);
  assert.equal(lowerQualityIndex(session([source('A', 1080), source('B', 480), source('B', 720)])), 2);
  assert.equal(lowerQualityIndex(session(list, 3)), null);
  assert.equal(lowerQualityIndex(session([source('A'), source('B', 480)])), null);
});

test('only waits close together count', () => {
  let stalls: number[] = [];
  let tooMany = false;
  for (const at of [0, 1000, STALL_WINDOW_MS + 500]) ({ stalls, tooMany } = addStall(stalls, at));
  assert.equal(tooMany, false);
  ({ tooMany } = addStall(stalls, STALL_WINDOW_MS + 900));
  assert.equal(tooMany, true);
});
