import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { openTestDrizzleDb } from '../../plugins/__tests__/helpers.ts';
import { migrateDatabase } from '../../plugins/database.ts';
import { FAVORITES_ID, addListItem, createList, getListItems, getLists, removeListItem } from '../lists.repository.ts';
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
  it('always has favorites, and adds and removes titles once', () =>
    withDb((db) => {
      createList(db, 'Weekend', 10);
      assert.deepEqual(getLists(db).map((l) => l.name), ['Favorites', 'Weekend']);
      const item = { titleId: 7, mediaType: 'movie' as const, title: 'Seven', posterPath: null };
      addListItem(db, FAVORITES_ID, item);
      addListItem(db, FAVORITES_ID, item);
      assert.equal(getListItems(db, FAVORITES_ID).length, 1);
      removeListItem(db, FAVORITES_ID, item);
      assert.deepEqual(getListItems(db, FAVORITES_ID), []);
    }));
});
