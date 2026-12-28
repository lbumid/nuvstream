import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { InstalledPlugin } from '../../plugins/types.ts';
import { type TestRuntime, testProvider } from '../test-provider.ts';

const plugin = (origin: 'nuvio' | 'cloudstream') => ({ id: 'p', name: 'P', origin }) as InstalledPlugin;
const link = { url: 'https://cdn.example/a.mp4', name: 'A', quality: 1080 };

const runtime = (changes: Partial<TestRuntime>): TestRuntime => ({
  runNuvio: async () => JSON.stringify([link]),
  getPluginSettings: () => ({}),
  homeCloudstream: async () => {
    throw new Error('no home page');
  },
  searchCloudstream: async () => ({ items: [{ name: 'Film', url: 'u' }] }) as never,
  loadCloudstream: async () => ({ dataUrl: 'd', episodes: [] }) as never,
  loadCloudstreamLinks: async () => ({ provider: 'P', links: [link], subtitles: [] }) as never,
  ...changes,
});

test('a Nuvio provider works, returns nothing, or fails', async () => {
  const works = await testProvider(plugin('nuvio'), null, runtime({}));
  assert.equal(works.status, 'works');
  assert.equal(works.sources.length, 1);
  assert.equal((await testProvider(plugin('nuvio'), null, runtime({ runNuvio: async () => '[]' }))).status, 'empty');
  const failed = await testProvider(plugin('nuvio'), null, runtime({ runNuvio: () => Promise.reject(new Error('403')) }));
  assert.equal(failed.status, 'error');
  assert.equal(failed.steps[0]!.detail, '403');
});

test('a CloudStream provider without a home page still passes on its links', async () => {
  const result = await testProvider(plugin('cloudstream'), null, runtime({}));
  assert.equal(result.status, 'works');
  assert.deepEqual(
    result.steps.map((s) => [s.label, s.ok]),
    [['Home page', false], ['Search', true], ['Load', true], ['Links', true]],
  );
});
