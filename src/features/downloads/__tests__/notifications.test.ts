import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createNotificationTracker } from '../notifications.ts';
import type { DownloadRecord } from '../types.ts';

const record = (changes: Partial<DownloadRecord>) =>
  ({ id: 'a', title: 'Movie', status: 'downloading', bytesDownloaded: 10, totalBytes: 100, ...changes }) as DownloadRecord;

test('progress is throttled, but a change of state is shown at once', () => {
  const track = createNotificationTracker();
  assert.equal(track([record({})], 0).show[0]?.progress, 10);
  assert.equal(track([record({ bytesDownloaded: 20 })], 500).show.length, 0);
  assert.equal(track([record({ bytesDownloaded: 30 })], 1500).show[0]?.progress, 30);
  assert.equal(track([record({ status: 'paused', bytesDownloaded: 30 })], 1600).show[0]?.state, 'paused');
});

test('a removed download loses its notification, and old finished ones get none', () => {
  const track = createNotificationTracker();
  assert.equal(track([record({ id: 'old', status: 'completed' })], 0).show.length, 0);
  track([record({})], 0);
  assert.equal(track([record({ status: 'completed' })], 10).show[0]?.text, 'Download done');
  assert.deepEqual(track([], 20).dismiss, ['a']);
});
