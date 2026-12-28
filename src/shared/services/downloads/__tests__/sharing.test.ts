import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { openTestDrizzleDb } from '../../plugins/__tests__/helpers.ts';
import { migrateDatabase } from '../../plugins/database.ts';
import type { MediaRef, StreamSource } from '../../sources/types.ts';
import { DownloadManager } from '../download-manager.ts';
import { DownloadStore } from '../download-store.ts';
import { isVisible, type DownloadViewer } from '../sharing.ts';
import type { DownloadRecord } from '../types.ts';

const owned = (...profileIds: string[]) => ({ profileIds }) as DownloadRecord;
const viewer = (profileId: string, shared = false): DownloadViewer => ({ profileId, profileIds: ['a', 'b'], shared });

describe('sharing downloads between profiles', () => {
  it('shows everything while sharing is on', () => {
    assert.equal(isVisible(owned('a'), viewer('b', true)), true);
  });

  it('shows only a profile own downloads while sharing is off', () => {
    assert.equal(isVisible(owned('a'), viewer('a')), true);
    assert.equal(isVisible(owned('a'), viewer('b')), false);
  });

  it('keeps older downloads and those of deleted profiles visible', () => {
    assert.equal(isVisible(owned(), viewer('b')), true);
    assert.equal(isVisible({} as DownloadRecord, viewer('b')), true);
    assert.equal(isVisible(owned('gone'), viewer('b')), true);
  });
});

describe('one copy, several profiles', () => {
  it('adds a second profile to a download and keeps the files until the last one deletes it', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuv-share-'));
    const { db, close } = openTestDrizzleDb(path.join(dir, 'test.db'));
    try {
      migrateDatabase(db);
      const removed: (string | null)[] = [];
      let active = 'a';
      const manager = new DownloadManager({
        store: new DownloadStore(db),
        executor: {
          getFreeDiskBytes: async () => null,
          createTempPath: (id) => `${id}.part`,
          createFinalPath: (id) => `${id}.mp4`,
          moveToFinal: async () => {},
          deleteSafely: async (file) => void removed.push(file),
          fileExists: () => true,
          createTask: () => ({
            start: async () => ({ bytesDownloaded: 5, totalBytes: 5 }),
            pause: async () => {},
            cancel: async () => {},
          }),
        },
        getViewer: () => viewer(active),
      });
      const movie: MediaRef = { kind: 'tmdb', id: 1, type: 'movie' };
      const source: StreamSource = {
        id: 's',
        origin: 'nuvio',
        pluginId: 'p',
        provider: 'p',
        url: 'https://cdn.example/a.mp4',
        type: 'file',
        headers: {},
        subtitles: [],
        drm: false,
        downloadable: true,
      };

      const { id } = await manager.enqueue('Film', source, movie);
      await new Promise((resolve) => setTimeout(resolve, 50));
      await assert.rejects(manager.enqueue('Film', source, movie), /already downloaded/);

      active = 'b';
      assert.equal((await manager.enqueue('Film', source, movie)).id, id);
      assert.deepEqual(manager.list()[0]!.profileIds, ['a', 'b']);

      removed.length = 0;
      await manager.delete(id);
      assert.deepEqual(manager.list()[0]!.profileIds, ['a']);
      assert.equal(removed.length, 0);

      active = 'a';
      await manager.delete(id);
      assert.equal(manager.list().length, 0);
      assert.ok(removed.length > 0);
    } finally {
      close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
