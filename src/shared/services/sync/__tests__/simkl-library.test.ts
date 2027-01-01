import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { getListItems } from '../../library/lists.repository.ts';
import { isTitleWatched, listContinueWatching, listProgressFor, saveWatchProgress } from '../../library/watch-progress.repository.ts';
import { openTestDrizzleDb } from '../../plugins/__tests__/helpers.ts';
import { migrateDatabase } from '../../plugins/database.ts';
import { SyncApiError } from '../trakt-client.ts';
import {
  SIMKL_LIST_ID,
  flushSimklWrites,
  pullSimklLibrary,
  queueSimklWrite,
  saveRemoteContinueWatching,
  unwatchShow,
  writeFor,
  type SimklApi,
} from '../simkl-library.ts';
import type { SettingStore } from '../settings.ts';

function memoryStore(): SettingStore {
  const map = new Map<string, string>();
  return {
    getSetting: (key) => map.get(key) ?? null,
    setSetting: (key, value) => void map.set(key, value),
  };
}

const noWait = async () => {};

function recording(fail?: (path: string) => Error | null) {
  const sent: { path: string; body: unknown }[] = [];
  const api: SimklApi = async <T>(_method: string, path: string, _query?: unknown, body?: unknown) => {
    const error = fail?.(path);
    if (error) throw error;
    sent.push({ path, body });
    return null as T;
  };
  return { api, sent };
}

describe('Simkl write queue', () => {
  it('sends only the latest change to a title, then empties', async () => {
    const store = memoryStore();
    queueSimklWrite(store, { key: 'a', path: '/sync/history', body: 1 });
    queueSimklWrite(store, { key: 'a', path: '/sync/history/remove', body: 2 });
    const { api, sent } = recording();
    await flushSimklWrites(store, api, noWait);
    await flushSimklWrites(store, api, noWait);
    assert.deepEqual(sent, [{ path: '/sync/history/remove', body: 2 }]);
  });

  it('keeps a change that may succeed later and drops one Simkl calls wrong', async () => {
    const store = memoryStore();
    queueSimklWrite(store, { key: 'bad', path: '/bad', body: 1 });
    queueSimklWrite(store, { key: 'good', path: '/good', body: 2 });
    const offline = recording((path) => (path === '/bad' ? new SyncApiError('down', 503) : null));
    await assert.rejects(flushSimklWrites(store, offline.api, noWait));
    assert.equal(offline.sent.length, 0);

    const back = recording((path) => (path === '/bad' ? new SyncApiError('wrong', 400) : null));
    await flushSimklWrites(store, back.api, noWait);
    assert.deepEqual(back.sent, [{ path: '/good', body: 2 }]);
  });
});

async function withDb(run: (db: ReturnType<typeof openTestDrizzleDb>['db']) => Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvstream-simkl-'));
  const { db, close } = openTestDrizzleDb(path.join(dir, 'test.db'));
  try {
    migrateDatabase(db);
    await run(db);
  } finally {
    close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const noPoster = async () => null;
const watchedAt = '2026-05-01T00:00:00Z';

/** An account with one watched movie, one finished show and one planned movie. */
const account: SimklApi = async <T>(_method: string, path: string) => {
  const movie = (tmdb: string, status: string) => ({ status, last_watched_at: watchedAt, movie: { title: 'M', ids: { tmdb } } });
  const show = {
    status: 'completed',
    last_watched_at: watchedAt,
    show: { title: 'S', ids: { tmdb: '2' } },
    seasons: [{ number: 1, episodes: [{ number: 1, watched_at: watchedAt }, { number: 2 }] }],
  };
  const responses: Record<string, unknown> = {
    '/sync/activities': { all: watchedAt },
    '/sync/all-items/movies': { movies: [movie('1', 'completed')] },
    '/sync/all-items/shows': { shows: [show] },
    '/sync/all-items/movies/plantowatch': { movies: [movie('3', 'plantowatch')] },
  };
  return (responses[path] ?? {}) as T;
};

describe('Simkl library', () => {
  it('imports watched titles and Plan to Watch, and asks nothing more when nothing changed', () =>
    withDb(async (db) => {
      const store = memoryStore();
      const saved = await pullSimklLibrary(db, store, account, noPoster, () => {});
      assert.equal(saved, 3);
      assert.ok(isTitleWatched(db, 'tmdb:movie:1'));
      assert.ok(isTitleWatched(db, 'tmdb:tv:2'));
      assert.deepEqual(getListItems(db, SIMKL_LIST_ID).map((i) => i.titleId), [3]);
      assert.equal(await pullSimklLibrary(db, store, account, noPoster, () => {}), 0);
    }));

  it('fills Continue Watching without overriding what was watched here since', () =>
    withDb(async (db) => {
      const paused = (tmdbId: number) => ({
        service: 'simkl' as const,
        id: tmdbId,
        kind: 'movie' as const,
        progress: 40,
        pausedAt: watchedAt,
        tmdbId,
        imdbId: null,
        season: null,
        episode: null,
        title: 'Paused',
      });
      saveWatchProgress(db, {
        resumeKey: 'tmdb:movie:2',
        mediaKey: 'tmdb:movie:2',
        title: 'Local',
        posterUrl: null,
        episodeLine: null,
        pluginId: null,
        pageUrl: null,
        position: 500,
        duration: 1000,
        updatedAt: Date.parse(watchedAt) + 1000,
      });
      const cleared: string[] = [];
      await saveRemoteContinueWatching(db, [paused(1), paused(2)], noPoster, (key) => cleared.push(key));
      const rows = listContinueWatching(db);
      assert.deepEqual(rows.map((r) => [r.title, r.position]), [['Local', 500], ['Paused', 40]]);
      assert.deepEqual(cleared, []);
    }));

  it('keeps watched history when a title only leaves Plan to Watch', () =>
    withDb(async (db) => {
      await pullSimklLibrary(db, memoryStore(), account, noPoster, () => {});
      assert.equal(writeFor(db, { kind: 'watchlist', mediaType: 'tv', titleId: 2, member: false }), null);
      assert.equal(
        writeFor(db, { kind: 'watchlist', mediaType: 'movie', titleId: 3, member: false })?.path,
        '/sync/history/remove',
      );
    }));
});

const row = (resumeKey: string) => ({
  resumeKey,
  mediaKey: resumeKey.split(':').slice(0, 3).join(':'),
  title: 'Local',
  posterUrl: null,
  episodeLine: null,
  pluginId: null,
  pageUrl: null,
  position: 1,
  duration: 1,
  updatedAt: Date.parse(watchedAt),
});

const keys = (db: Parameters<typeof saveWatchProgress>[0], mediaKey: string) =>
  listProgressFor(db, mediaKey).map((r) => r.resumeKey).sort();

/** An account as it answers at one point in time. */
function snapshot(stamp: string, removed: string, responses: Record<string, unknown>): SimklApi {
  return async <T>(_method: string, route: string, query?: Record<string, string>) => {
    if (route === '/sync/activities') return { all: stamp, tv_shows: { all: stamp, removed_from_list: removed } } as T;
    return (responses[query?.extended === 'ids_only' ? `ids ${route}` : route] ?? {}) as T;
  };
}

const episodes = (count: number, numbers: number[]) => ({
  status: 'watching',
  watched_episodes_count: count,
  show: { title: 'S', ids: { tmdb: '2' } },
  seasons: [{ number: 1, episodes: numbers.map((number) => ({ number, watched_at: watchedAt })) }],
});

describe('Simkl two-way history', () => {
  it('uploads only what the account is missing, once', () =>
    withDb(async (db) => {
      saveWatchProgress(db, row('tmdb:movie:1'));
      saveWatchProgress(db, row('tmdb:movie:9'));
      saveWatchProgress(db, row('tmdb:tv:2:s1e1'));
      saveWatchProgress(db, row('tmdb:tv:2:s1e3'));
      const store = memoryStore();
      await pullSimklLibrary(db, store, account, noPoster, () => {});
      const { api, sent } = recording();
      await flushSimklWrites(store, api, noWait);
      const at = new Date(watchedAt).toISOString();
      assert.deepEqual(sent, [
        { path: '/sync/history', body: { movies: [{ ids: { tmdb: '9' }, watched_at: at }] } },
        {
          path: '/sync/history',
          body: { shows: [{ ids: { tmdb: '2' }, seasons: [{ number: 1, episodes: [{ number: 3, watched_at: at }] }] }] },
        },
      ]);
      await pullSimklLibrary(db, store, account, noPoster, () => {});
      await flushSimklWrites(store, api, noWait);
      assert.equal(sent.length, 2);
    }));

  it('applies removals made on Simkl to what it had synced, and nothing else', () =>
    withDb(async (db) => {
      const store = memoryStore();
      const pull = (api: SimklApi) => pullSimklLibrary(db, store, api, noPoster, () => {});
      await pull(snapshot('1', '', { '/sync/all-items/shows': { shows: [episodes(2, [1, 2])] } }));
      saveWatchProgress(db, row('tmdb:tv:2:s1e9'));

      // A list of episodes shorter than its count is incomplete, so it removes nothing.
      await pull(snapshot('2', '', { '/sync/all-items': { shows: [episodes(2, [1])] } }));
      assert.equal(keys(db, 'tmdb:tv:2').length, 3);

      await pull(snapshot('3', '', { '/sync/all-items': { shows: [episodes(1, [1])] } }));
      assert.deepEqual(keys(db, 'tmdb:tv:2'), ['tmdb:tv:2:s1e1', 'tmdb:tv:2:s1e9']);

      // An empty answer is not taken to mean everything is gone.
      await pull(snapshot('4', 'x', {}));
      assert.equal(keys(db, 'tmdb:tv:2').length, 2);

      await pull(snapshot('5', 'y', { 'ids /sync/all-items/movies': { movies: [{ movie: { ids: { tmdb: '7' } } }] } }));
      assert.deepEqual(keys(db, 'tmdb:tv:2'), ['tmdb:tv:2:s1e9']);
    }));

  it('unmarks a show and its episodes, and asks Simkl to remove it', () =>
    withDb(async (db) => {
      saveWatchProgress(db, row('tmdb:tv:2:s1e1'));
      unwatchShow(db, memoryStore(), 'tmdb:tv:2');
      assert.deepEqual(keys(db, 'tmdb:tv:2'), []);
      assert.equal(
        writeFor(db, { kind: 'watched', mediaType: 'tv', titleId: 2, watched: false })?.path,
        '/sync/history/remove',
      );
    }));
});
