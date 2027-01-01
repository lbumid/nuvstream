import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { SourceCache, mediaRefCacheKey } from '../source-cache.ts';
import type { MediaRef, SourceEvent, StreamSource } from '../types.ts';

const movieRef: MediaRef = { kind: 'tmdb', id: 603, type: 'movie' };
const episodeRef: MediaRef = { kind: 'tmdb', id: 1396, type: 'tv', season: 1, episode: 2 };

const stream = (id: string, providerId: string, url = `https://cdn.example/${id}.m3u8`): StreamSource => ({
  id,
  origin: 'nuvio',
  pluginId: providerId,
  providerId,
  provider: providerId,
  url,
  type: 'hls',
  quality: 1080,
  headers: {},
  subtitles: [],
  drm: false,
  downloadable: true,
});

describe('SourceCache', () => {
  it('builds deterministic cache keys for movies, episodes, cloudstream, and addons', () => {
    assert.equal(mediaRefCacheKey(movieRef), 'tmdb:movie:603');
    assert.equal(mediaRefCacheKey(episodeRef), 'tmdb:tv:1396:s1e2');
    assert.equal(
      mediaRefCacheKey({ kind: 'cloudstream', pluginId: 'p1', provider: 'P1', data: '/x' }),
      'cs:p1:/x',
    );
    assert.equal(
      mediaRefCacheKey({ kind: 'addon', addonId: 'a1', type: 'movie', id: 'tt1', metaId: 'tt1' }),
      'addon:a1:movie:tt1',
    );
  });

  it('caches results within TTL, tracks latency, and refetches after TTL expires', async () => {
    let now = 1000;
    let calls = 0;
    const cache = new SourceCache({ ttlMs: 5000, clock: () => now });
    const fetcher = async (_ref: MediaRef, onEvent: (e: SourceEvent) => void) => {
      calls++;
      now += 150;
      onEvent({ kind: 'source', source: stream('s1', 'fast') });
      now += 350;
      onEvent({ kind: 'source', source: stream('s2', 'slow') });
      // Duplicate URL+headers should be deduplicated.
      onEvent({ kind: 'source', source: stream('s2-dup', 'slow', 'https://cdn.example/s2.m3u8') });
    };

    const first = await cache.start(movieRef, fetcher);
    assert.equal(calls, 1);
    assert.equal(first.status, 'done');
    assert.equal(first.sources.length, 2);
    assert.deepEqual(first.latencies, { fast: 150, slow: 500 });

    // Within TTL: does not refetch.
    now += 4000;
    const second = await cache.start(movieRef, fetcher);
    assert.equal(calls, 1);
    assert.equal(second.sources.length, 2);

    // Past TTL: returns null from get() and refetches on start().
    now += 2000;
    assert.equal(cache.get(movieRef), null);
    await cache.start(movieRef, fetcher);
    assert.equal(calls, 2);
  });

  it('deduplicates concurrent calls and notifies subscribers incrementally', async () => {
    let now = 0;
    let calls = 0;
    const seenCounts: number[] = [];
    const cache = new SourceCache({ clock: () => now });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));

    const unsubscribe = cache.subscribe(movieRef, () => {
      seenCounts.push(cache.peek(movieRef)?.sources.length ?? 0);
    });

    const fetcher = async (_ref: MediaRef, onEvent: (e: SourceEvent) => void) => {
      calls++;
      now = 200;
      onEvent({ kind: 'source', source: stream('s1', 'p1') });
      await gate;
    };

    const p1 = cache.start(movieRef, fetcher);
    const p2 = cache.start(movieRef, fetcher);
    assert.equal(calls, 1);
    release();
    const [r1, r2] = await Promise.all([p1, p2]);
    unsubscribe();
    assert.equal(r1.sources.length, 1);
    assert.equal(r2.sources.length, 1);
    assert.ok(seenCounts.includes(1));
  });

  it('ignores stale events from an older run superseded by force refresh or invalidate', async () => {
    const cache = new SourceCache();
    let emitOld!: (e: SourceEvent) => void;
    let finishOld!: () => void;
    const oldPromise = cache.start(movieRef, (_ref, onEvent) => {
      emitOld = onEvent;
      return new Promise<void>((r) => (finishOld = r));
    });

    await cache.start(
      movieRef,
      async (_ref, onEvent) => {
        onEvent({ kind: 'source', source: stream('new', 'p-new') });
      },
      { force: true },
    );

    emitOld({ kind: 'source', source: stream('old', 'p-old') });
    finishOld();
    await oldPromise;

    assert.deepEqual(
      cache.get(movieRef)?.sources.map((s) => s.id),
      ['new'],
    );

    cache.invalidate(movieRef);
    assert.equal(cache.get(movieRef), null);
  });
});
