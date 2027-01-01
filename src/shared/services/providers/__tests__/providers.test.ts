import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { sql } from 'drizzle-orm';

import { DownloadStore } from '../../downloads/download-store.ts';
import { sameMedia } from '../../downloads/library.ts';
import { refreshProvider } from '../../downloads/refresh-source.ts';
import { listContinueWatching, saveWatchProgress } from '../../library/watch-progress.repository.ts';
import { createNodeFileStore, createNodeSafeModeBridge, nodeSha256, openTestDrizzleDb } from '../../plugins/__tests__/helpers.ts';
import { PluginStore, getUserVersion, migrateDatabase } from '../../plugins/database.ts';
import { PluginManager } from '../../plugins/plugin-manager.ts';
import { SafeModeGuard } from '../../plugins/safe-mode.ts';
import type { InstalledPlugin, PluginRuntime, ProviderInfo } from '../../plugins/types.ts';
import { getPluginSettings, savePluginSettings } from '../../sources/plugin-settings.ts';
import { type SourceResolverRuntime, resolveSources } from '../../sources/source-resolver.ts';
import type { MediaRef } from '../../sources/types.ts';
import { keyScope, listProviders, pluginProviders, providerNamed } from '../providers.ts';

const info = (name: string): ProviderInfo => ({ name, lang: 'en', types: ['Movie'], hasMainPage: true });

const plugin = (id: string, changes: Partial<InstalledPlugin> = {}) =>
  ({ id, name: id, origin: 'cloudstream', enabled: true, ...changes }) as InstalledPlugin;

const two = (changes: Partial<InstalledPlugin> = {}) => plugin('ext', { providers: [info('One'), info('Two')], ...changes });

type Call = [step: string, plugin: string, provider: string | null | undefined];

/** Each provider has one film, whose link says which provider gave it. */
function runtime(calls: Call[] = [], changes: Partial<SourceResolverRuntime> = {}): SourceResolverRuntime {
  return {
    runNuvio: async () => JSON.stringify([{ url: 'https://cdn.test/n.mp4' }]),
    getPluginSettings: () => ({}),
    searchCloudstream: async (p, _query, provider) => {
      calls.push(['search', p.id, provider]);
      return { provider: '', hasDownloadSupport: true, items: [{ name: 'Film', url: 'u', apiName: '', type: 'Movie', posterUrl: null, year: null }] };
    },
    loadCloudstream: async () => ({ type: 'Movie', dataUrl: 'd', episodes: [], year: null, name: 'Film' }) as never,
    loadCloudstreamLinks: async (p, _data, provider) => {
      calls.push(['links', p.id, provider]);
      const link = { name: 'L', source: 'Host', url: `https://cdn.test/${p.id}-${provider}.mp4`, quality: 720, type: 'VIDEO', headers: {} };
      return { provider: provider ?? 'First', hasDownloadSupport: true, links: [link], subtitles: [] };
    },
    ...changes,
  };
}

const film: MediaRef = { kind: 'tmdb', id: 1, type: 'movie', title: 'Film' };
const resolve = (ref: MediaRef, plugins: InstalledPlugin[], rt = runtime(), extra = {}) =>
  resolveSources(ref, { plugins, runtime: rt, onEvent: () => undefined, ...extra });

const withDb = (run: (file: string, dir: string) => void | Promise<void>) => async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuv-providers-'));
  try {
    await run(path.join(dir, 'nuvstream.db'), dir);
  } finally {
    // Installed files are read-only, which Windows will not remove.
    for (const name of fs.readdirSync(dir, { recursive: true }) as string[]) fs.chmodSync(path.join(dir, name), 0o755);
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

test('provider ids: a Nuvio plugin and a lone or unknown provider keep the plugin id', () => {
  const ids = (p: InstalledPlugin) => pluginProviders(p).map((x) => x.id);
  assert.deepEqual(ids(plugin('nuvio:r:a', { origin: 'nuvio' })), ['nuvio:r:a']);
  assert.deepEqual(ids(plugin('cs:r:a')), ['cs:r:a']);
  assert.deepEqual(ids(plugin('cs:r:a', { providers: [info('Only')] })), ['cs:r:a']);
  assert.deepEqual(ids(two()), ['ext#One', 'ext#Two']);

  const [lone] = pluginProviders(plugin('cs:r:a', { providers: [info('Only')] }));
  assert.deepEqual([lone!.name, lone!.engineName], ['cs:r:a', null]);
  // The first keeps the keys saved before; others cannot clash with it.
  assert.deepEqual(pluginProviders(two()).map(keyScope), ['ext', 'ext#Two']);
  assert.equal(providerNamed(two(), 'Two').id, 'ext#Two');
  assert.equal(providerNamed(two(), 'Gone').id, 'ext#One');
});

test('a provider is on only when the extension and its own switch are', () => {
  const on = (p: InstalledPlugin) => listProviders([p]).map((x) => x.enabled);
  assert.deepEqual(on(two({ disabledProviders: ['One'] })), [false, true]);
  assert.deepEqual(on(two({ enabled: false })), [false, false]);
});

test('C4.1 Nuvio provider IDs, settings and switches are unchanged', withDb(async (file) => {
  const db = openTestDrizzleDb(file);
  const store = new PluginStore(db.db);
  savePluginSettings(store, 'nuvio:r:a', { token: 'x' });
  const nuvio = plugin('nuvio:r:a', { origin: 'nuvio' });
  const [provider] = pluginProviders(nuvio);
  assert.deepEqual(getPluginSettings(store, provider!.id), { token: 'x' });
  const { sources, providers } = await resolve(film, [nuvio]);
  assert.deepEqual([sources[0]!.pluginId, sources[0]!.providerId, providers[0]!.providerId], ['nuvio:r:a', 'nuvio:r:a', 'nuvio:r:a']);
  assert.equal((await resolve(film, [{ ...nuvio, enabled: false }])).providers.length, 0);
  db.close();
}));

test('C4.2 two providers give separate groups and one failing does not hide the other', async () => {
  const rt = runtime();
  const search = rt.searchCloudstream!;
  rt.searchCloudstream = (p, q, provider) => (provider === 'One' ? Promise.reject(new Error('down')) : search(p, q, provider));
  const { sources, providers } = await resolve(film, [two()], rt);
  assert.deepEqual(
    providers.map((p) => [p.providerId, p.pluginId, p.provider, p.status]),
    [['ext#One', 'ext', 'One', 'failed'], ['ext#Two', 'ext', 'Two', 'found']],
  );
  assert.deepEqual(sources.map((s) => [s.providerId, s.pluginId, s.provider]), [['ext#Two', 'ext', 'Host']]);
});

test('a lone provider keeps its label and is asked without a name', async () => {
  const calls: Call[] = [];
  const lone = plugin('cs:r:a', { name: 'Ext', providers: [info('Api')] });
  const { sources, providers } = await resolve(film, [lone], runtime(calls));
  assert.deepEqual([providers[0]!.provider, providers[0]!.providerId, sources[0]!.provider], ['Ext', 'cs:r:a', 'Host']);
  assert.deepEqual(calls.map((c) => c[2]), [null, null]);
});

test('C4.3 links load from the title\'s provider, and older titles use the first', async () => {
  const from = async (provider: string, target = two()) => {
    const calls: Call[] = [];
    const result = await resolve({ kind: 'cloudstream', pluginId: 'ext', provider, data: 'd' }, [target], runtime(calls));
    return [calls[0]?.[2], result.providers[0]?.providerId];
  };
  assert.deepEqual(await from('Two'), ['Two', 'ext#Two']);
  assert.deepEqual(await from('An old name'), ['One', 'ext#One']);
  assert.deepEqual(await from('Two', plugin('ext')), [null, 'ext']);
  assert.deepEqual(await from('Two', two({ disabledProviders: ['Two'] })), [undefined, undefined]);
});

test('C4.4 the concurrency limit counts providers', async () => {
  let running = 0;
  let most = 0;
  const rt = runtime([], {
    searchCloudstream: async () => {
      most = Math.max(most, ++running);
      await new Promise((done) => setTimeout(done, 5));
      running--;
      return { provider: '', hasDownloadSupport: true, items: [] };
    },
  });
  const many = plugin('ext', { providers: Array.from({ length: 10 }, (_, i) => info(`P${i}`)) });
  const { providers } = await resolve(film, [many], rt);
  assert.equal(most, 6);
  assert.equal(providers.length, 10);
});

test('download refresh asks the provider a source came from, or else the first', async () => {
  const asked = async (providerId: string | null, plugins = [two()]) => {
    const calls: Call[] = [];
    await resolve(film, plugins, runtime(calls), { only: refreshProvider({ pluginId: 'ext', providerId }, plugins) });
    return calls.filter((c) => c[0] === 'search').map((c) => c[2]);
  };
  assert.deepEqual(await asked('ext#Two'), ['Two']);
  assert.deepEqual(await asked(null), ['One']);
  // Saved while the extension had one provider.
  assert.deepEqual(await asked('ext'), ['One']);
  assert.deepEqual(await asked('ext', [plugin('ext')]), [null]);
});

test('downloads of the same address from two providers are told apart', () => {
  const ref = { kind: 'cloudstream' as const, pluginId: 'ext', provider: 'One', data: 'd' };
  assert.equal(sameMedia(ref, { ...ref, provider: 'Renamed' }), true);
  assert.equal(sameMedia(ref, { ...ref, provider: 'Two', scope: 'ext#Two' }), false);
});

test('migration 10 keeps rows saved before', withDb((file) => {
  const first = openTestDrizzleDb(file);
  migrateDatabase(first.db, 9);
  first.db.run(sql`INSERT INTO installed_plugins (id, origin, repository_url, internal_name, name, version, file_hash, status, active_path, installed_at, updated_at)
    VALUES ('p', 'cloudstream', 'r', 'a', 'A', '1', 'h', 'ready', '/a.cs3', 1, 2)`);
  first.db.run(sql`INSERT INTO downloads (id, title, origin, plugin_id, provider, url, stream_type, headers, status, created_at, updated_at)
    VALUES ('d', 'Film', 'cloudstream', 'p', 'Host', 'https://cdn.test/a.mp4', 'file', '{}', 'completed', 1, 2)`);
  first.db.run(sql`INSERT INTO watch_progress (resume_key, media_key, title, plugin_id, page_url, position, duration, updated_at)
    VALUES ('cs:p:d', 'cs:p:u', 'Film', 'p', 'u', 1, 10, 2)`);
  first.close();

  const second = openTestDrizzleDb(file);
  const store = new PluginStore(second.db);
  assert.equal(getUserVersion(second.db), 10);
  const saved = store.getInstalledPlugin('p')!;
  assert.deepEqual([saved.providers, saved.disabledProviders, saved.enabled], [null, [], true]);
  assert.equal(new DownloadStore(second.db).get('d')!.providerId, null);
  const [row] = listContinueWatching(second.db);
  assert.deepEqual([row!.resumeKey, row!.provider], ['cs:p:d', null]);
  saveWatchProgress(second.db, { ...row!, provider: 'Two' });
  // Playing a download knows no page, so the page and its provider stay.
  saveWatchProgress(second.db, { ...row!, pluginId: null, pageUrl: null, provider: null });
  assert.equal(listContinueWatching(second.db)[0]!.provider, 'Two');
  second.close();
}));

test('providers are saved, filled in for older installs, and switched off through updates', withDb(async (file, dir) => {
  const repo = 'https://repo.test/repo.json';
  const list = 'https://repo.test/list.json';
  let version = 1;
  const files = new Map<string, () => string>([
    [repo, () => JSON.stringify({ name: 'Repo', pluginLists: [list] })],
    [list, () => JSON.stringify([{ name: 'A', internalName: 'A', url: 'https://repo.test/a.cs3', version, status: 1, apiVersion: 1 }])],
    ['https://repo.test/a.cs3', () => `code ${version}`],
  ]);
  const unloaded: string[] = [];
  let names = ['One', 'Two'];
  let reads = 0;
  const pluginRuntime: PluginRuntime = {
    testLoad: async () => names.map(info),
    providers: async () => {
      reads++;
      return names.map(info);
    },
    unload: async (p) => void unloaded.push(p),
    unsupportedReason: () => null,
  };
  const db = openTestDrizzleDb(file);
  const store = new PluginStore(db.db);
  const manager = new PluginManager({
    store,
    fileStore: createNodeFileStore(path.join(dir, 'plugins')),
    safeMode: new SafeModeGuard(createNodeSafeModeBridge(path.join(dir, 'safe.json'))),
    runtime: pluginRuntime,
    http: { fetchBytes: async (url) => new TextEncoder().encode(files.get(url)!()) },
    sha256: nodeSha256,
  });
  await manager.addRepository(repo);
  const [entry] = manager.listCatalogPlugins();
  const installed = await manager.installPlugin(entry!.id, true);
  assert.deepEqual(installed.providers!.map((p) => p.name), names);
  assert.equal(await manager.fillProviders(), 0);

  await manager.setProviderEnabled(entry!.id, 'Two', false);
  version = 2;
  names = ['One', 'Two', 'Three'];
  await manager.refreshRepository(repo);
  const updated = await manager.updatePlugin(entry!.id);
  assert.deepEqual([updated.providers!.length, updated.disabledProviders], [3, ['Two']]);
  assert.deepEqual(unloaded, [installed.activePath]);

  const back = await manager.rollbackPlugin(entry!.id);
  assert.deepEqual([back.providers, back.disabledProviders], [null, ['Two']]);
  await manager.setPluginsEnabled([entry!.id], false);
  assert.equal(await manager.fillProviders(), 0);
  await manager.setPluginsEnabled([entry!.id], true);
  assert.equal(await manager.fillProviders(), 1);
  assert.equal(reads, 1);
  assert.deepEqual(store.getInstalledPlugin(entry!.id)!.disabledProviders, ['Two']);

  await manager.uninstallPlugin(entry!.id);
  assert.equal(unloaded.at(-1), back.activePath);
  db.close();
}));
