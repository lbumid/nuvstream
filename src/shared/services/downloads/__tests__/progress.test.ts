import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createSpeedTracker, formatTimeLeft, overallProgress, paceText, progressText } from '../progress.ts';
import type { DownloadRecord } from '../types.ts';

const MB = 1024 * 1024;
const record = (changes: Partial<DownloadRecord>) =>
  ({ id: 'a', status: 'downloading', streamType: 'mp4', bytesDownloaded: 0, totalBytes: 100 * MB, ...changes }) as DownloadRecord;

test('speed is averaged over the last seconds and forgotten when a download stops', () => {
  const tracker = createSpeedTracker();
  tracker.update([record({})], 0);
  assert.equal(tracker.speed('a', 500), null);
  for (let s = 1; s <= 20; s++) tracker.update([record({ bytesDownloaded: s * MB })], s * 1000);
  assert.ok(Math.abs(tracker.speed('a', 20_000)! - MB) < 1);
  // No data for a while means it is slowing down.
  assert.ok(tracker.speed('a', 40_000)! < MB / 2);
  tracker.update([record({ status: 'paused' })], 21_000);
  assert.equal(tracker.speed('a', 21_000), null);
});

test('starting again from zero does not give a negative speed', () => {
  const tracker = createSpeedTracker();
  tracker.update([record({ bytesDownloaded: 50 * MB })], 0);
  tracker.update([record({ bytesDownloaded: 0 })], 1000);
  tracker.update([record({ bytesDownloaded: 2 * MB })], 3000);
  assert.ok(Math.abs(tracker.speed('a', 3000)! - MB) < 1);
});

test('the texts say how much, how fast and how long', () => {
  const half = record({ bytesDownloaded: 50 * MB });
  assert.equal(progressText(half), '50% · 50.0 MB of 100.0 MB');
  assert.equal(progressText(record({ bytesDownloaded: 50 * MB, streamType: 'hls' })), '50% · 50.0 MB of about 100.0 MB');
  assert.equal(progressText(record({ bytesDownloaded: MB, totalBytes: null })), '1.0 MB');
  assert.equal(progressText(record({ status: 'queued' })), 'Waiting to download');
  assert.equal(paceText(half, MB), '1.0 MB/s · 50 s left');
  assert.equal(paceText(half, null), null);
  assert.equal(paceText(record({ status: 'paused' }), MB), 'Paused');
  assert.equal(formatTimeLeft(600), '10 min left');
  assert.equal(formatTimeLeft(5400), '1 h 30 min left');
});

test('a season counts finished and partly finished episodes', () => {
  const items = [record({ status: 'completed' }), record({ bytesDownloaded: 50 * MB }), record({ status: 'canceled' })];
  assert.equal(overallProgress(items), 0.75);
  assert.equal(overallProgress([record({ totalBytes: null })]), null);
});
