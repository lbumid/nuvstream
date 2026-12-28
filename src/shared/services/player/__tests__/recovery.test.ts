import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { StreamSource } from '../../sources/types.ts';
import { createPlaybackSession } from '../playback-session.ts';
import { STALL_WINDOW_MS, addStall, fallbackSession, lowerQualityIndex } from '../recovery.ts';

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
