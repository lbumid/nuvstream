import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { redactSecrets } from '../../../utils/redact.ts';
import { pickRefreshedSource } from '../../downloads/refresh-source.ts';
import { loadAddonSubtitles } from '../../player/load-subtitle-addons.ts';
import { getSubtitleAddons } from '../../player/subtitle-addons.ts';
import { openTestDrizzleDb } from '../../plugins/__tests__/helpers.ts';
import { migrateDatabase, PluginStore } from '../../plugins/database.ts';
import { type HttpFetcher, type InstalledPlugin, PluginManagerError } from '../../plugins/types.ts';
import { resolveSources, type SourceResolverRuntime } from '../../sources/source-resolver.ts';
import { AddonError, addAddon, fetchAddonJson, fillAddonManifests, readAddon } from '../load.ts';
import { addonAccepts, addonVideoId, parseAddonManifest } from '../manifest.ts';
import { type Addon, listAddons, updateAddon } from '../store.ts';
import { parseAddonStreams } from '../streams.ts';
import { addonId, manifestUrlFrom, resourceUrl } from '../url.ts';

const SECRET = 'account-key-123';
const ADDRESS = `https://addon.test/${SECRET}/manifest.json`;
const HASH = 'a'.repeat(40);

const manifestJson = (extra: object = {}) => ({
  id: 'test.addon',
  name: 'Test add-on',
  version: '1',
  types: ['movie', 'series'],
  idPrefixes: ['tt'],
  resources: ['stream'],
  ...extra,
});

const addon = (host: string, extra: object = {}): Addon => ({
  id: addonId(`https://${host}/manifest.json`),
  manifestUrl: `https://${host}/manifest.json`,
  name: host,
  logo: null,
  manifest: parseAddonManifest(manifestJson(extra))!,
  enabled: true,
  lastError: null,
});

const answers = (pages: Record<string, unknown>): HttpFetcher => ({
  async fetchBytes(url) {
    if (!(url in pages)) throw new PluginManagerError('HTTP_ERROR', `HTTP 404 fetching ${url}`);
    return new TextEncoder().encode(JSON.stringify(pages[url]));
  },
});

const offline: HttpFetcher = {
  async fetchBytes(url) {
    throw new PluginManagerError('NETWORK_ERROR', `Failed to fetch ${url}: Request failed: GET ${url}`, true);
  },
};

const runtime = (extra: Partial<SourceResolverRuntime>): SourceResolverRuntime => ({
  runNuvio: async () => '[]',
  loadCloudstreamLinks: async () => ({ provider: '', hasDownloadSupport: true, links: [], subtitles: [] }),
  getPluginSettings: () => ({}),
  ...extra,
});

const movie = { kind: 'tmdb', id: 5, type: 'movie' } as const;

async function withDb(run: (db: ReturnType<typeof openTestDrizzleDb>['db']) => Promise<void> | void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuv-addon-'));
  const opened = openTestDrizzleDb(path.join(dir, 'plugins.db'));
  try {
    await run(opened.db);
  } finally {
    opened.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('C3 add-ons', () => {
  it('C3.1 builds resource addresses as Nuvio does', () => {
    assert.equal(
      resourceUrl('https://a.test/k/manifest.json?token=1&b=%20', 'stream', 'series', "tt1:2:3 é!'()*~"),
      'https://a.test/k/stream/series/tt1%3A2%3A3%20%C3%A9%21%27%28%29%2A~.json?token=1&b=%20',
    );
    assert.equal(resourceUrl('https://a.test/manifest.json', 'catalog', 'movie', 'top', 'skip=20'), 'https://a.test/catalog/movie/top/skip=20.json');
    assert.equal(manifestUrlFrom('stremio://a.test/k/manifest.json'), 'https://a.test/k/manifest.json');
    assert.equal(manifestUrlFrom(' a.test/k/?x=1 '), 'https://a.test/k/manifest.json?x=1');
    assert.equal(manifestUrlFrom('hello'), null);
    assert.equal(manifestUrlFrom('ftp://a.test'), null);
  });

  it('C3.2 decides which add-ons are asked', () => {
    const manifest = parseAddonManifest(
      manifestJson({
        resources: ['stream', { name: 'subtitles', types: ['movie'], idPrefixes: ['kitsu:'] }, { name: 'meta' }, 7],
      }),
    )!;
    assert.equal(addonAccepts(manifest, 'stream', 'movie', 'tt1'), true);
    assert.equal(addonAccepts(manifest, 'stream', 'movie', 'kitsu:1'), false);
    assert.equal(addonAccepts(manifest, 'subtitles', 'series', 'kitsu:1'), false);
    assert.equal(addonAccepts(manifest, 'subtitles', 'movie', 'kitsu:1'), true);
    assert.equal(addonAccepts(manifest, 'meta', 'series', 'tt1'), true);
    assert.equal(addonAccepts(manifest, 'catalog', 'movie', 'tt1'), false);

    const video = { mediaType: 'tv', imdbId: 'tt1', tmdbId: '5', season: 2, episode: 3 } as const;
    assert.deepEqual(addonVideoId(manifest, 'stream', video), { type: 'series', id: 'tt1:2:3' });
    const tmdbOnly = parseAddonManifest(manifestJson({ idPrefixes: ['tmdb:'] }))!;
    assert.deepEqual(addonVideoId(tmdbOnly, 'stream', video), { type: 'series', id: 'tmdb:5:2:3' });
    assert.equal(addonVideoId(manifest, 'stream', { ...video, imdbId: null }), null);

    assert.equal(parseAddonManifest({ ...manifestJson(), scrapers: [] }), null);
    assert.equal(parseAddonManifest({ ...manifestJson(), pluginLists: [] }), null);
    assert.equal(parseAddonManifest({ name: 'x', resources: ['stream'] }), null);
  });

  it('C3.3 turns playable streams into sources', () => {
    const streams = [
      {
        name: 'Add-on\n1080p',
        description: 'Film 2019\n💾 1.5 GB',
        url: 'https://files.test/film.mp4',
        behaviorHints: { proxyHeaders: { request: { Referer: 'https://files.test/' } } },
        subtitles: [{ url: 'https://files.test/en.srt', lang: 'eng' }, { url: 5 }],
      },
      { title: 'HLS', url: 'https://files.test/play', behaviorHints: { filename: 'film.2160p.m3u8', videoSize: 42 } },
      { title: 'Torrent', infoHash: HASH, fileIdx: 2, sources: ['tracker:udp://t.test:1/announce', 'dht:x'] },
      { externalUrl: 'https://site.test' },
      { ytId: 'abc' },
      { nzbUrl: 'https://files.test/a.nzb' },
      { url: 'ftp://files.test/a.mp4' },
      null,
    ];
    const [file, hls, torrent, ...rest] = parseAddonStreams({ id: 'addon:1', name: 'Test' }, { streams });
    assert.equal(rest.length, 0);
    assert.deepEqual(
      [file!.origin, file!.provider, file!.pluginId, file!.type, file!.quality, file!.sizeBytes, file!.title],
      ['addon', 'Test', 'addon:1', 'file', 1080, 1.5 * 1024 ** 3, 'Film 2019 · 💾 1.5 GB'],
    );
    assert.equal(file!.headers.Referer, 'https://files.test/');
    assert.deepEqual(file!.subtitles, [{ url: 'https://files.test/en.srt', language: 'eng' }]);
    assert.deepEqual([hls!.type, hls!.quality, hls!.sizeBytes, hls!.downloadable], ['hls', 2160, 42, true]);
    assert.deepEqual([torrent!.type, torrent!.torrent?.fileIndex, torrent!.torrent?.trackers], ['torrent', 2, ['udp://t.test:1/announce']]);
    assert.deepEqual(parseAddonStreams({ id: 'a', name: 'b' }, { streams: 'no' }), []);
  });

  it('C3.4 shows every add-on that answers when others fail or hang', async () => {
    const addons = [addon('good.test'), addon('broken.test'), addon('slow.test'), { ...addon('off.test'), enabled: false }];
    const asked: string[] = [];
    let lookups = 0;
    const { sources, providers } = await resolveSources(movie, {
      plugins: [],
      timeoutMs: 50,
      onEvent: () => {},
      runtime: runtime({
        listAddons: () => addons,
        getImdbId: async () => (lookups++, 'tt9'),
        loadAddon: async (url) => {
          asked.push(url);
          if (url.includes('broken')) throw new Error(`boom ${url}`);
          if (url.includes('slow')) return new Promise(() => {});
          return { streams: [{ url: 'https://files.test/a.mp4' }] };
        },
      }),
    });
    assert.equal(lookups, 1);
    assert.equal(asked[0], 'https://good.test/stream/movie/tt9.json');
    assert.equal(asked.length, 3);
    assert.equal(sources.length, 1);
    assert.deepEqual(
      providers.map((p) => [p.provider, p.status]),
      [['good.test', 'found'], ['broken.test', 'failed'], ['slow.test', 'timeout']],
    );
    assert.ok(!JSON.stringify(providers).includes('boom'));
  });

  it('C3.4 still runs plugins without an IMDb id', async () => {
    const plugin = { id: 'nuvio:1', name: 'P', origin: 'nuvio', enabled: true } as InstalledPlugin;
    const { sources } = await resolveSources(movie, {
      plugins: [plugin],
      onEvent: () => {},
      runtime: runtime({
        runNuvio: async () => JSON.stringify([{ url: 'https://files.test/p.mp4' }]),
        listAddons: () => [addon('good.test')],
        getImdbId: async () => Promise.reject(new Error('no key')),
        loadAddon: async () => assert.fail('an add-on that needs an IMDb id was asked'),
      }),
    });
    assert.equal(sources.length, 1);
  });

  it('refreshes a download from the same add-on when two share a name', () => {
    const [source] = parseAddonStreams({ id: 'addon:1', name: 'Same' }, { streams: [{ url: 'https://files.test/a.mp4' }] });
    const other = { ...source!, pluginId: 'addon:2', url: 'https://files.test/b.mp4' };
    const record = { pluginId: 'addon:2', provider: 'Same', streamType: 'file', quality: null, sourceTitle: null } as const;
    assert.equal(pickRefreshedSource(record, [source!, other])?.url, other.url);
    assert.equal(pickRefreshedSource({ ...record, pluginId: 'addon:gone' }, [source!])?.url, source!.url);
  });

  it('C3.5 keeps saved subtitle add-ons, also while offline', () =>
    withDb(async (db) => {
      migrateDatabase(db, 8);
      const old = [
        { url: `https://subs.test/${SECRET}`, name: 'Subs' },
        { url: 'https://two.test', name: 'Two' },
      ];
      db.run(`INSERT INTO settings (key, value) VALUES ('subtitle_addons', '${JSON.stringify(old)}')`);
      const store = new PluginStore(db);

      assert.deepEqual(
        listAddons(store).map((a) => [a.name, a.manifestUrl, a.enabled, a.manifest]),
        [
          ['Subs', `https://subs.test/${SECRET}/manifest.json`, true, null],
          ['Two', 'https://two.test/manifest.json', true, null],
        ],
      );
      assert.equal(await fillAddonManifests(store, offline), false);
      const tracks = await loadAddonSubtitles(getSubtitleAddons(store), 'tt1', { season: 1, episode: 2 }, undefined, async (url) => ({
        subtitles: [{ url: `${url}.srt`, lang: 'eng' }],
      }));
      assert.deepEqual(tracks.map((t) => t.addon), ['Subs', 'Two']);
      assert.ok(tracks[1]!.url.startsWith('https://two.test/subtitles/series/tt1%3A1%3A2.json'));

      const web = answers({ 'https://two.test/manifest.json': manifestJson({ resources: ['subtitles', 'stream'] }) });
      assert.equal(await fillAddonManifests(store, web), true);
      assert.equal(listAddons(store)[1]!.name, 'Test add-on');

      // The move happens once, and switching off and adding again keep one row.
      updateAddon(store, 'https://two.test/manifest.json', { enabled: false });
      assert.equal(getSubtitleAddons(store).length, 1);
      await addAddon(store, 'stremio://two.test/manifest.json', web);
      assert.equal(listAddons(store).length, 2);
      assert.equal(getSubtitleAddons(store).length, 2);
    }));

  it('C3.6 never puts the address in an error or report', () =>
    withDb(async (db) => {
      const clean = (text: string) => assert.ok(!text.includes(SECRET), text);
      for (const attempt of [fetchAddonJson(ADDRESS, 100, offline), readAddon(ADDRESS, answers({})), readAddon(ADDRESS, answers({ [ADDRESS]: {} }))]) {
        await assert.rejects(attempt, (err: unknown) => {
          assert.ok(err instanceof AddonError);
          clean(`${err.message} ${err.stack} ${String(err.cause)}`);
          return true;
        });
      }

      const store = new PluginStore(db);
      await addAddon(store, ADDRESS, answers({ [ADDRESS]: manifestJson() }));
      const { providers } = await resolveSources(movie, {
        plugins: [],
        onEvent: () => {},
        runtime: runtime({
          listAddons: () => listAddons(store),
          getImdbId: async () => 'tt9',
          loadAddon: (url) => fetchAddonJson(url, 100, offline),
        }),
      });
      assert.equal(providers[0]!.status, 'failed');
      clean(JSON.stringify(providers));
      // A report that quotes one of its addresses anyway is cleaned.
      clean(redactSecrets(`GET https://addon.test/${SECRET}/stream/movie/tt9.json failed`));
    }));
});
