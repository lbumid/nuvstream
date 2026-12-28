import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import {
  advanceToNextSource,
  buildExpoVideoSource,
  createPlaybackSession,
  formatTime,
} from '../../player/playback-session.ts';
import { getResumePosition, saveResumePosition } from '../../player/resume-store.ts';
import { openTestDrizzleDb } from '../../plugins/__tests__/helpers.ts';
import { PluginStore } from '../../plugins/database.ts';
import type { StreamSource } from '../../sources/types.ts';
import { SearchCoordinator, type SearchSnapshot } from '../search-coordinator.ts';

function makeSource(id: string, type: StreamSource['type'], headers: Record<string, string> = {}): StreamSource {
  return {
    id,
    origin: 'nuvio',
    pluginId: 'p1',
    provider: id,
    url: `https://cdn.example/${id}.mp4`,
    type,
    headers,
    subtitles: [],
    drm: false,
    downloadable: true,
  };
}

describe('Phase 3 search coordinator and player session', () => {
  it('T3.1 stale search response never replaces a newer search', async () => {
    const snapshots: SearchSnapshot[] = [];
    const coordinator = new SearchCoordinator((s) => snapshots.push(s));

    let resolveOld!: (v: { csItems: Array<{ name: string; url: string; apiName: string; type: null; posterUrl: null; year: null }> }) => void;
    const oldPromise = coordinator.search('old query', [
      {
        id: 'cs1',
        label: 'CS1',
        origin: 'cloudstream',
        run: () => new Promise((resolve) => { resolveOld = resolve; }),
      },
    ]);

    const newPromise = coordinator.search('new query', [
      {
        id: 'cs1',
        label: 'CS1',
        origin: 'cloudstream',
        run: async () => ({
          csItems: [{ name: 'New Movie', url: 'https://x/new', apiName: 'CS1', type: null, posterUrl: null, year: null }],
        }),
      },
    ]);

    await newPromise;
    // Resolve the stale search AFTER the newer search already completed.
    resolveOld({
      csItems: [{ name: 'Old Movie', url: 'https://x/old', apiName: 'CS1', type: null, posterUrl: null, year: null }],
    });
    await oldPromise;

    const latest = snapshots[snapshots.length - 1]!;
    assert.equal(latest.query, 'new query');
    assert.equal(latest.groups[0]?.csItems[0]?.name, 'New Movie');
  });

  it('T3.1 / DS-4 keeps healthy provider results when another provider fails', async () => {
    let last: SearchSnapshot | null = null;
    const coordinator = new SearchCoordinator((s) => { last = s; });

    await coordinator.search('matrix', [
      {
        id: 'bad',
        label: 'Bad',
        origin: 'cloudstream',
        run: async () => { throw new Error('network down'); },
      },
      {
        id: 'good',
        label: 'Good',
        origin: 'tmdb',
        run: async () => ({
          tmdbItems: [{
            id: 603,
            mediaType: 'movie',
            title: 'The Matrix',
            year: 1999,
            posterUrl: null,
            backdropUrl: null,
            overview: '',
            rating: 8.7,
          }],
        }),
      },
    ]);

    assert.equal(last!.groups.find((g) => g.id === 'bad')?.status, 'error');
    assert.equal(last!.groups.find((g) => g.id === 'good')?.status, 'found');
    assert.equal(last!.groups.find((g) => g.id === 'good')?.tmdbItems[0]?.title, 'The Matrix');
  });

  it('T3.6 fails over to next unfailed source while preserving position', () => {
    const s1 = makeSource('s1', 'hls', { Referer: 'https://a.test' });
    const s2 = makeSource('s2', 'dash');
    const s3 = makeSource('s3', 'file');

    const initial = createPlaybackSession('Test', 'k1', [s1, s2, s3], 0, 0);
    assert.deepEqual(buildExpoVideoSource(s1), {
      uri: s1.url,
      headers: { Referer: 'https://a.test' },
      contentType: 'hls',
    });
    assert.equal(buildExpoVideoSource(s2).contentType, 'dash');
    assert.equal(buildExpoVideoSource(s3).contentType, 'progressive');

    const next1 = advanceToNextSource(initial, 142.8, true)!;
    assert.equal(next1.activeIndex, 1);
    assert.equal(next1.positionSeconds, 142.8);
    assert.deepEqual(next1.failedIndices, [0]);

    const next2 = advanceToNextSource(next1, 142.8, true)!;
    assert.equal(next2.activeIndex, 2);
    assert.equal(next2.positionSeconds, 142.8);
    assert.deepEqual(next2.failedIndices, [0, 1]);

    const none = advanceToNextSource(next2, 142.8, true);
    assert.equal(none, null);
    assert.equal(formatTime(3725), '1:02:05');
    assert.equal(formatTime(65), '1:05');
  });

  it('persists resume positions in SQLite via Drizzle', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvstream-phase3-'));
    const { db, close } = openTestDrizzleDb(path.join(dir, 'test.db'));
    const store = new PluginStore(db);
    try {
      assert.equal(getResumePosition(store, 'tmdb:movie:603'), 0);
      saveResumePosition(store, 'tmdb:movie:603', 318.9);
      assert.equal(getResumePosition(store, 'tmdb:movie:603'), 318);
    } finally {
      close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
