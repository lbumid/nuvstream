import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { openTestDrizzleDb } from '../../plugins/__tests__/helpers.ts';
import { LATEST_SCHEMA_VERSION, getUserVersion, migrateDatabase } from '../../plugins/database.ts';
import type { StreamSource } from '../../sources/types.ts';
import { DEFAULT_USER_AGENT } from '../../sources/user-agent.ts';
import { DownloadManager } from '../download-manager.ts';
import { DownloadStore } from '../download-store.ts';
import {
  type DownloadError,
  type DownloadExecutor,
  type DownloadRecord,
  DownloadValidationError,
} from '../types.ts';

function makeSource(overrides: Partial<StreamSource> = {}): StreamSource {
  return {
    id: 'src-1',
    origin: 'nuvio',
    pluginId: 'p1',
    provider: 'TestProvider',
    url: 'https://cdn.example/video.mp4',
    type: 'file',
    headers: { Referer: 'https://example.test' },
    subtitles: [],
    drm: false,
    downloadable: true,
    ...overrides,
  };
}

function createFakeExecutor(
  dir: string,
  options: {
    freeBytes?: number | null;
    run?: (record: DownloadRecord, onProgress: (b: number, t: number | null) => void) => Promise<{ bytesDownloaded: number; totalBytes: number | null }>;
  } = {},
): DownloadExecutor {
  return {
    async getFreeDiskBytes() {
      return options.freeBytes ?? 10 * 1024 * 1024 * 1024;
    },
    createTempPath(id) {
      return path.join(dir, `${id}.part`);
    },
    createFinalPath(id) {
      return path.join(dir, `${id}.mp4`);
    },
    async moveToFinal(tempPath, finalPath) {
      if (!fs.existsSync(tempPath)) fs.writeFileSync(tempPath, 'data');
      fs.renameSync(tempPath, finalPath);
    },
    async deleteSafely(p) {
      if (p && fs.existsSync(p)) fs.unlinkSync(p);
    },
    fileExists(p) {
      return Boolean(p && fs.existsSync(p));
    },
    createTask(record, onProgress) {
      return {
        async start() {
          if (options.run) return options.run(record, onProgress);
          fs.writeFileSync(record.tempPath!, 'hello');
          onProgress(5, 5);
          return { bytesDownloaded: 5, totalBytes: 5 };
        },
        async pause() {},
        async cancel() {},
      };
    },
  };
}

describe('Phase 4 DownloadManager (Drizzle + SQLite)', () => {
  it('migrates schema to v3 and completes a download with offline playback source (T4.1, T4.7)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvstream-dl-'));
    const { db, close } = openTestDrizzleDb(path.join(dir, 'test.db'));
    try {
      migrateDatabase(db);
      assert.equal(getUserVersion(db), LATEST_SCHEMA_VERSION);
      assert.ok(LATEST_SCHEMA_VERSION >= 3);

      const store = new DownloadStore(db);
      const dm = new DownloadManager({ store, executor: createFakeExecutor(dir) });
      const rec = await dm.enqueue('Sample Movie', makeSource());
      // Wait for async startInternal
      await new Promise((r) => setTimeout(r, 20));

      const done = dm.list().find((d) => d.id === rec.id)!;
      assert.equal(done.status, 'completed');
      assert.ok(done.localPath && fs.existsSync(done.localPath));
      assert.equal(done.tempPath, null);

      const offline = dm.toOfflineStreamSource(done.id)!;
      assert.equal(offline.url, done.localPath);
      assert.equal(offline.provider, 'TestProvider (Offline)');

      await dm.delete(done.id);
      assert.equal(dm.list().length, 0);
      assert.equal(fs.existsSync(done.localPath!), false);
    } finally {
      close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('downloads with the default User-Agent unless the source supplies one', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvstream-dl-'));
    const { db, close } = openTestDrizzleDb(path.join(dir, 'test.db'));
    try {
      migrateDatabase(db);
      const sent: Record<string, string>[] = [];
      const dm = new DownloadManager({
        store: new DownloadStore(db),
        executor: createFakeExecutor(dir, {
          run: async (record) => {
            sent.push(record.headers);
            throw new Error('Connection lost');
          },
        }),
      });
      const plain = await dm.enqueue('Plain', makeSource({ id: 'plain' }));
      await new Promise((r) => setTimeout(r, 20));
      await dm.enqueue('Own', makeSource({ id: 'own', headers: { 'user-agent': 'Source/1.0' } }));
      await new Promise((r) => setTimeout(r, 20));
      await dm.resume(plain.id);
      await new Promise((r) => setTimeout(r, 20));

      const withDefault = { Referer: 'https://example.test', 'User-Agent': DEFAULT_USER_AGENT };
      assert.deepEqual(sent, [withDefault, { 'User-Agent': 'Source/1.0' }, withDefault]);
      // The record keeps what the source gave.
      assert.deepEqual(dm.list().find((d) => d.id === plain.id)!.headers, { Referer: 'https://example.test' });

      const mpv = fs.readFileSync('modules/engine/android/src/main/java/expo/modules/nuvstream/player/MpvPlayer.kt', 'utf8');
      assert.ok(mpv.includes(`"${DEFAULT_USER_AGENT}"`));
    } finally {
      close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('runs only as many downloads at once as allowed, and starts the next one after', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvstream-dl-'));
    const { db, close } = openTestDrizzleDb(path.join(dir, 'test.db'));
    try {
      migrateDatabase(db);
      const finish: (() => void)[] = [];
      let now = 0;
      const dm = new DownloadManager({
        store: new DownloadStore(db),
        maxActive: 1,
        clock: () => ++now,
        executor: createFakeExecutor(dir, {
          run: () => new Promise((resolve) => finish.push(() => resolve({ bytesDownloaded: 1, totalBytes: 1 }))),
        }),
      });
      const first = await dm.enqueue('One', makeSource({ id: 'one' }));
      const second = await dm.enqueue('Two', makeSource({ id: 'two' }));
      const status = (id: string) => dm.list().find((d) => d.id === id)!.status;
      assert.equal(status(first.id), 'downloading');
      assert.equal(status(second.id), 'queued');

      finish[0]!();
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(status(first.id), 'completed');
      assert.equal(status(second.id), 'downloading');

      // Pausing frees the place as well.
      const third = await dm.enqueue('Three', makeSource({ id: 'three' }));
      await dm.pause(second.id);
      assert.equal(status(third.id), 'downloading');
    } finally {
      close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('holds each movie or episode once, however often download is tapped', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvstream-dl-'));
    const { db, close } = openTestDrizzleDb(path.join(dir, 'test.db'));
    try {
      migrateDatabase(db);
      let now = 0;
      const dm = new DownloadManager({
        store: new DownloadStore(db),
        clock: () => ++now,
        executor: createFakeExecutor(dir, { run: () => new Promise(() => undefined) }),
      });
      const movie = { kind: 'tmdb' as const, type: 'movie' as const, id: 7, title: 'Movie', year: 2020, alternativeTitles: [] };
      const sized = makeSource({ sizeBytes: 1000 });
      // Two taps at once, both waiting on the free space check.
      const results = await Promise.allSettled([dm.enqueue('Movie', sized, movie), dm.enqueue('Movie', sized, movie)]);
      assert.deepEqual(results.map((r) => r.status), ['fulfilled', 'rejected']);
      assert.equal(dm.list().length, 1);
      const id = dm.list()[0]!.id;

      // The same source again resumes a paused download.
      await dm.pause(id);
      assert.equal((await dm.enqueue('Movie', sized, movie)).id, id);
      assert.equal(dm.list().length, 1);

      // Another source takes an unfinished download's place.
      await dm.pause(id);
      const other = await dm.enqueue('Movie', makeSource({ url: 'https://cdn.example/other.mp4' }), movie);
      assert.notEqual(other.id, id);
      assert.deepEqual(dm.list().map((r) => r.id), [other.id]);
    } finally {
      close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('recovers interrupted downloads as paused on restart (T4.3)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvstream-dl-'));
    const { db, close } = openTestDrizzleDb(path.join(dir, 'test.db'));
    try {
      migrateDatabase(db);
      const store = new DownloadStore(db);
      store.upsert({
        id: 'dl-crash',
        title: 'Interrupted',
        origin: 'nuvio',
        pluginId: 'p1',
        provider: 'P1',
        url: 'https://cdn.example/a.mp4',
        streamType: 'file',
        headers: {},
        drm: false,
        downloadable: true,
        status: 'downloading',
        localPath: null,
        tempPath: path.join(dir, 'dl-crash.part'),
        bytesDownloaded: 100,
        totalBytes: 500,
        refreshAttempted: false,
        error: null,
        quality: null,
        sourceTitle: null,
        meta: null,
        mediaRef: null,
        subtitles: [],
        createdAt: 1,
        updatedAt: 1,
      });

      const dm = new DownloadManager({ store, executor: createFakeExecutor(dir) });
      assert.deepEqual(dm.recover(), ['dl-crash']);
      const rec = dm.list()[0]!;
      assert.equal(rec.status, 'paused');
      assert.equal(rec.bytesDownloaded, 100);
    } finally {
      close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refreshes an expired link exactly once (T4.4)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvstream-dl-'));
    const { db, close } = openTestDrizzleDb(path.join(dir, 'test.db'));
    let refreshCalls = 0;
    let attempts = 0;
    try {
      migrateDatabase(db);
      const store = new DownloadStore(db);
      const dm = new DownloadManager({
        store,
        executor: createFakeExecutor(dir, {
          async run(rec) {
            attempts++;
            if (attempts === 1) {
              const err: DownloadError = new Error('HTTP 403 Forbidden');
              err.httpStatus = 403;
              throw err;
            }
            fs.writeFileSync(rec.tempPath!, 'ok');
            return { bytesDownloaded: 2, totalBytes: 2 };
          },
        }),
        async refreshSource() {
          refreshCalls++;
          return makeSource({ url: 'https://cdn.example/refreshed.mp4' });
        },
      });

      const rec = await dm.enqueue('Expiring', makeSource());
      await new Promise((r) => setTimeout(r, 30));

      assert.equal(refreshCalls, 1);
      assert.equal(attempts, 2);
      const done = dm.list().find((d) => d.id === rec.id)!;
      assert.equal(done.status, 'completed');
      assert.equal(done.url, 'https://cdn.example/refreshed.mp4');
      assert.equal(done.refreshAttempted, true);
    } finally {
      close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('blocks DRM streams, non-downloadable streams, and insufficient disk space (T4.5, T4.6)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvstream-dl-'));
    const { db, close } = openTestDrizzleDb(path.join(dir, 'test.db'));
    try {
      migrateDatabase(db);
      const store = new DownloadStore(db);
      const dm = new DownloadManager({
        store,
        executor: createFakeExecutor(dir, { freeBytes: 10 * 1024 * 1024 }),
      });

      await assert.rejects(
        () => dm.enqueue('DRM', makeSource({ drm: true })),
        (err: unknown) => err instanceof DownloadValidationError && err.code === 'DRM_UNSUPPORTED',
      );
      await assert.rejects(
        () => dm.enqueue('NoDL', makeSource({ downloadable: false })),
        (err: unknown) => err instanceof DownloadValidationError && err.code === 'DOWNLOAD_UNSUPPORTED',
      );
      await assert.rejects(
        () => dm.enqueue('Huge', makeSource({ sizeBytes: 1024 * 1024 * 1024 })),
        (err: unknown) => err instanceof DownloadValidationError && err.code === 'INSUFFICIENT_SPACE',
      );
      assert.equal(dm.list().length, 0);
    } finally {
      close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
