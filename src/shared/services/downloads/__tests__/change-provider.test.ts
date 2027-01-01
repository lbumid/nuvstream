import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { openTestDrizzleDb } from '../../plugins/__tests__/helpers.ts';
import { migrateDatabase } from '../../plugins/database.ts';
import type { StreamSource } from '../../sources/types.ts';
import { DownloadManager } from '../download-manager.ts';
import { DownloadStore } from '../download-store.ts';
import { type DownloadExecutor, shouldChangeProvider } from '../types.ts';

const source = (provider: string): StreamSource => ({
  id: provider,
  origin: 'nuvio',
  pluginId: provider,
  provider,
  url: `https://cdn.example/${provider}.mp4`,
  type: 'file',
  headers: {},
  subtitles: [],
  drm: false,
  downloadable: true,
});

/** Only the provider named `working` delivers a file. */
const executor: DownloadExecutor = {
  getFreeDiskBytes: async () => null,
  createTempPath: (id) => `${id}.part`,
  createFinalPath: (id) => `${id}.mp4`,
  moveToFinal: async () => {},
  deleteSafely: async () => {},
  fileExists: () => true,
  createTask: (record) => ({
    async start() {
      if (record.provider !== 'working') throw new Error('HTTP 500');
      return { bytesDownloaded: 5, totalBytes: 5 };
    },
    pause: async () => {},
    cancel: async () => {},
  }),
};

test('a failing download moves on until a provider delivers, or none are left', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuv-alt-'));
  const { db, close } = openTestDrizzleDb(path.join(dir, 'test.db'));
  try {
    migrateDatabase(db);
    let offered = ['broken', 'working'];
    const asked: string[][] = [];
    const switches: string[] = [];
    const manager = new DownloadManager({
      store: new DownloadStore(db),
      executor,
      onProviderChange: (record, from) => switches.push(`${from} > ${record.provider}`),
      findAlternative: async (_, tried) => {
        asked.push(tried);
        const next = offered.find((provider) => !tried.includes(provider));
        return next ? source(next) : null;
      },
    });
    const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

    const { id } = await manager.enqueue('Film', source('first'));
    await settle();
    assert.deepEqual(asked, [['first'], ['first', 'broken']]);
    assert.deepEqual(switches, ['first > broken', 'broken > working']);
    const done = manager.store.get(id)!;
    assert.equal(done.status, 'completed');
    assert.equal(done.provider, 'working');
    assert.equal(done.url, source('working').url);

    offered = [];
    const second = await manager.enqueue('Other film', source('other'));
    await settle();
    assert.equal(manager.store.get(second.id)!.status, 'failed');
  } finally {
    close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a dropped connection keeps the partial download with its provider', () => {
  assert.equal(shouldChangeProvider(new Error('Network request failed'), 1000), false);
  assert.equal(shouldChangeProvider(new Error('Network request failed'), 0), true);
  assert.equal(shouldChangeProvider(new Error('HTTP 503'), 1000), true);
  assert.equal(shouldChangeProvider(new Error('Not enough free storage space'), 0), false);
});
