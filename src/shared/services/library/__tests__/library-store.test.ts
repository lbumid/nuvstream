import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { openTestDrizzleDb } from '../../plugins/__tests__/helpers.ts';
import { migrateDatabase } from '../../plugins/database.ts';
import {
  FAVORITES_ID,
  WATCH_LATER_ID,
  addListItem,
  createList,
  formatListMeta,
  formatListTimestamp,
  getListItems,
  getListLastAddedAt,
  getLists,
  removeListItem,
} from '../lists.repository.ts';
import {
  type WatchProgress,
  listContinueWatching,
  listProgressFor,
  saveWatchProgress,
  tmdbMediaKey,
} from '../watch-progress.repository.ts';

function withDb(run: (db: ReturnType<typeof openTestDrizzleDb>['db']) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvstream-lib-'));
  const { db, close } = openTestDrizzleDb(path.join(dir, 'test.db'));
  try {
    migrateDatabase(db);
    run(db);
  } finally {
    close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const progress = (resumeKey: string, position: number, updatedAt: number, extra: Partial<WatchProgress> = {}) => ({
  resumeKey,
  mediaKey: tmdbMediaKey(resumeKey) ?? resumeKey,
  title: 'Title',
  posterUrl: null,
  episodeLine: null,
  pluginId: null,
  pageUrl: null,
  position,
  duration: 100,
  updatedAt,
  ...extra,
});

describe('watch progress', () => {
  it('keeps one entry per show, from the episode watched last', () =>
    withDb((db) => {
      saveWatchProgress(db, progress('tmdb:tv:1:s1e1', 50, 1));
      saveWatchProgress(db, progress('tmdb:tv:1:s1e2', 20, 2));
      saveWatchProgress(db, progress('tmdb:movie:2', 30, 3));
      assert.deepEqual(listContinueWatching(db).map((p) => p.resumeKey), ['tmdb:movie:2', 'tmdb:tv:1:s1e2']);
      assert.equal(listProgressFor(db, 'tmdb:tv:1').length, 2);
    }));

  it('drops finished titles', () =>
    withDb((db) => {
      saveWatchProgress(db, progress('tmdb:movie:2', 30, 1));
      saveWatchProgress(db, progress('tmdb:movie:2', 95, 2));
      assert.deepEqual(listContinueWatching(db), []);
    }));

  it('keeps the extension page when a download of the same video is played', () =>
    withDb((db) => {
      saveWatchProgress(db, progress('cs:p:data', 10, 1, { pluginId: 'p', pageUrl: 'https://page' }));
      saveWatchProgress(db, progress('cs:p:data', 40, 2));
      const [saved] = listContinueWatching(db);
      assert.equal(saved?.position, 40);
      assert.equal(saved?.pageUrl, 'https://page');
    }));
});

describe('lists', () => {
  it('has Watch Later as default list and Favorites as a separate list', () =>
    withDb((db) => {
      createList(db, 'Weekend', 10);
      assert.deepEqual(
        getLists(db).map((l) => [l.id, l.name]),
        [
          [WATCH_LATER_ID, 'Watch Later'],
          [FAVORITES_ID, 'Favorites'],
          ['list-10', 'Weekend'],
        ],
      );
      const item = { titleId: 7, mediaType: 'movie' as const, title: 'Seven', posterPath: null };
      addListItem(db, WATCH_LATER_ID, item);
      addListItem(db, WATCH_LATER_ID, item);
      assert.equal(getListItems(db, WATCH_LATER_ID).length, 1);
      assert.deepEqual(getListItems(db, FAVORITES_ID), []);
      removeListItem(db, WATCH_LATER_ID, item);
      assert.deepEqual(getListItems(db, WATCH_LATER_ID), []);
    }));

  it('returns last added timestamp and formats movie/series counts with timestamp', () =>
    withDb((db) => {
      const now = Date.UTC(2027, 0, 10, 12, 0, 0);
      assert.equal(getListLastAddedAt(db, WATCH_LATER_ID), null);
      addListItem(db, WATCH_LATER_ID, { titleId: 1, mediaType: 'movie', title: 'A', posterPath: null }, now - 3 * 3_600_000);
      addListItem(db, WATCH_LATER_ID, { titleId: 2, mediaType: 'tv', title: 'B', posterPath: null }, now - 2 * 3_600_000);
      addListItem(db, WATCH_LATER_ID, { titleId: 3, mediaType: 'movie', title: 'C', posterPath: null }, now - 1 * 3_600_000);
      const last = getListLastAddedAt(db, WATCH_LATER_ID);
      assert.equal(last, now - 3_600_000);
      assert.equal(formatListMeta(getListItems(db, WATCH_LATER_ID), last, now), '2 movies | 1 series | 1h ago');
      assert.equal(formatListMeta([], null, now), '0 movies | 0 series');
      assert.equal(formatListTimestamp(now - 30_000, now), 'Just now');
      assert.equal(formatListTimestamp(now - 5 * 60_000, now), '5m ago');
      assert.equal(formatListTimestamp(now - 2 * 86_400_000, now), '2d ago');
      assert.equal(formatListTimestamp(Date.UTC(2027, 0, 1, 12, 0, 0), now), 'Jan 1');
    }));
});
