import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { openTestDrizzleDb } from '../../plugins/__tests__/helpers.ts';
import { PluginStore } from '../../plugins/database.ts';
import type { CatalogPlugin, InstalledPlugin } from '../../plugins/types.ts';
import { TmdbClient } from '../../metadata/tmdb-client.ts';
import { redactHeaders, redactSecrets, redactUrl } from '../../../utils/redact.ts';
import {
  dedupeSources,
  filterSources,
  normalizeCloudstreamLinks,
  normalizeNuvioStreams,
} from '../normalize.ts';
import { buildExpoVideoSource } from '../../player/playback-session.ts';
import { DEFAULT_USER_AGENT } from '../user-agent.ts';
import { getPluginSettings, savePluginSettings } from '../plugin-settings.ts';
import { resolveSources } from '../source-resolver.ts';
import type { SourceEvent } from '../types.ts';

function makeInstalled(id: string, name: string, origin: 'nuvio' | 'cloudstream'): InstalledPlugin {
  return {
    id,
    origin,
    repositoryUrl: 'https://repo.example/manifest.json',
    internalName: name,
    name,
    version: '1.0.0',
    previousVersion: null,
    fileHash: 'abc',
    previousFileHash: null,
    hashVerified: true,
    rolledBackFromVersion: null,
    rolledBackFromHash: null,
    enabled: true,
    status: 'ready',
    activePath: `/private/${id}`,
    previousPath: null,
    lastError: null,
    unsupportedReason: null,
    installedAt: 1,
    updatedAt: 1,
  };
}

function makeCatalog(id: string, types: string[]): CatalogPlugin {
  return {
    id,
    origin: 'nuvio',
    repositoryUrl: 'https://repo.example/manifest.json',
    internalName: id,
    name: id,
    version: '1.0.0',
    fileUrl: 'https://repo.example/p.js',
    fileHash: null,
    authorDisabled: false,
    description: null,
    language: null,
    types,
    tvTypes: [],
    apiVersion: null,
    iconUrl: null,
    unsupportedReason: null,
    installError: null,
  };
}

describe('Phase 2 source resolver, settings, TMDB & redaction', () => {
  it('T2.3 converts IMDb ID, passes tv vs series, and handles missing seasons', async () => {
    const tvPlugin = makeInstalled('nuvio-tv', 'TV Plugin', 'nuvio');
    const seriesPlugin = makeInstalled('nuvio-series', 'Series Plugin', 'nuvio');
    const calls: { id: string; tmdbId: string; type: string; season: number | null; episode: number | null }[] = [];
    const events: SourceEvent[] = [];

    const result = await resolveSources(
      { kind: 'tmdb', id: 'tt0903747', type: 'tv' },
      {
        plugins: [tvPlugin, seriesPlugin],
        onEvent: (e) => events.push(e),
        runtime: {
          async resolveImdbId(imdbId) {
            assert.equal(imdbId, 'tt0903747');
            return { id: 1396, mediaType: 'tv', imdbId };
          },
          getCatalogMetadata(id) {
            return id === 'nuvio-series'
              ? makeCatalog(id, ['movie', 'series'])
              : makeCatalog(id, ['movie', 'tv']);
          },
          getPluginSettings: () => ({}),
          loadCloudstreamLinks: async () => ({ provider: '', hasDownloadSupport: false, links: [], subtitles: [] }),
          async runNuvio(plugin, tmdbId, mediaType, season, episode) {
            calls.push({ id: plugin.id, tmdbId, type: mediaType, season, episode });
            return JSON.stringify([{ name: plugin.name, url: `https://cdn.example/${plugin.id}.mp4`, quality: '1080p' }]);
          },
        },
      },
    );

    assert.equal(result.sources.length, 2);
    assert.deepEqual(
      calls.sort((a, b) => a.id.localeCompare(b.id)),
      [
        { id: 'nuvio-series', tmdbId: '1396', type: 'series', season: null, episode: null },
        { id: 'nuvio-tv', tmdbId: '1396', type: 'tv', season: null, episode: null },
      ],
    );
    assert.ok(events.some((e) => e.kind === 'provider' && e.state.status === 'waiting'));
    assert.ok(events.some((e) => e.kind === 'source'));
  });

  it('T2.4 invalid plugin output reports a provider error without crashing other providers', async () => {
    const bad = makeInstalled('nuvio-bad', 'Bad', 'nuvio');
    const good = makeInstalled('nuvio-good', 'Good', 'nuvio');

    const result = await resolveSources(
      { kind: 'tmdb', id: 603, type: 'movie' },
      {
        plugins: [bad, good],
        onEvent: () => undefined,
        runtime: {
          getPluginSettings: () => ({}),
          loadCloudstreamLinks: async () => ({ provider: '', hasDownloadSupport: false, links: [], subtitles: [] }),
          async runNuvio(plugin) {
            if (plugin.id === 'nuvio-bad') return '{"not":"an array"}';
            return JSON.stringify([{ name: 'Good', url: 'https://cdn.example/movie.m3u8', quality: '4K' }]);
          },
        },
      },
    );

    assert.equal(result.sources.length, 1);
    assert.equal(result.sources[0]!.quality, 2160);
    assert.equal(result.sources[0]!.type, 'hls');
    assert.equal(result.providers.find((p) => p.pluginId === 'nuvio-bad')?.status, 'failed');
    assert.equal(result.providers.find((p) => p.pluginId === 'nuvio-good')?.status, 'found');
  });

  it('T2.5 hanging provider times out while fast provider returns immediately', async () => {
    const hang = makeInstalled('nuvio-hang', 'Hang', 'nuvio');
    const fast = makeInstalled('nuvio-fast', 'Fast', 'nuvio');
    const seenOrder: string[] = [];

    const result = await resolveSources(
      { kind: 'tmdb', id: 603, type: 'movie' },
      {
        plugins: [hang, fast],
        timeoutMs: 80,
        onEvent: (e) => {
          if (e.kind === 'provider' && (e.state.status === 'found' || e.state.status === 'timeout')) {
            seenOrder.push(`${e.state.pluginId}:${e.state.status}`);
          }
        },
        runtime: {
          getPluginSettings: () => ({}),
          loadCloudstreamLinks: async () => ({ provider: '', hasDownloadSupport: false, links: [], subtitles: [] }),
          async runNuvio(plugin) {
            if (plugin.id === 'nuvio-hang') {
              await new Promise(() => undefined);
            }
            return JSON.stringify([{ name: 'Fast', url: 'https://cdn.example/fast.mp4', quality: '720p' }]);
          },
        },
      },
    );

    assert.equal(result.sources.length, 1);
    assert.deepEqual(seenOrder, ['nuvio-fast:found', 'nuvio-hang:timeout']);
  });

  it('T2.6 normalizes both formats, deduplicates, filters and respects hasDownloadSupport', () => {
    const nuvio = normalizeNuvioStreams(
      'n1',
      'Nuvio',
      JSON.stringify([
        { name: 'A', url: 'https://cdn.example/v.mp4', quality: '1080p', headers: { Referer: 'https://a.test' } },
        { name: 'Dup', url: 'https://cdn.example/v.mp4', quality: '1080p', headers: { referer: 'https://a.test' } },
        { name: 'Bad', url: 'javascript:alert(1)' },
      ]),
    );
    const cs = normalizeCloudstreamLinks('c1', {
      provider: 'CS',
      hasDownloadSupport: false,
      links: [
        { name: 'Main', source: 'CS', url: 'https://cdn.example/stream.mpd', quality: 720, type: 'DASH', headers: {} },
      ],
      subtitles: [{ url: 'https://cdn.example/en.vtt', language: 'English' }],
    });

    const combined = dedupeSources([...nuvio, ...cs]);
    assert.equal(combined.length, 2);
    assert.equal(combined[0]!.downloadable, true);
    assert.equal(combined[1]!.downloadable, false);
    assert.equal(combined[1]!.type, 'dash');
    assert.equal(combined[1]!.subtitles.length, 1);

    const onlyHd = filterSources(combined, { minQuality: 1080 });
    assert.equal(onlyHd.length, 1);
    assert.equal(onlyHd[0]!.origin, 'nuvio');
  });

  it("reads CloudStream's unknown quality from the link's name, not as 400p", () => {
    const link = { source: 'CS', quality: 400, type: 'VIDEO', headers: {} };
    const sources = normalizeCloudstreamLinks('c1', {
      provider: 'CS',
      hasDownloadSupport: true,
      links: [
        { ...link, name: 'Live', url: 'https://cdn.example/a.mp4' },
        { ...link, name: 'Film 1080p', url: 'https://cdn.example/b.mp4' },
      ],
      subtitles: [],
    });
    assert.deepEqual(sources.map((s) => s.quality), [undefined, 1080]);
  });

  it('gives every source a User-Agent for playback, keeping the one it supplies', () => {
    const own = { 'user-agent': 'Source/1.0' };
    const streams = [{ url: 'https://cdn.example/a.mp4' }, { url: 'https://cdn.example/b.mp4', headers: own }];
    const sources = [
      ...normalizeNuvioStreams('n1', 'Nuvio', JSON.stringify(streams)),
      ...normalizeCloudstreamLinks('c1', {
        provider: 'CS',
        hasDownloadSupport: true,
        links: streams.map((s) => ({ name: 'n', source: 'CS', quality: 720, type: 'VIDEO', headers: {}, ...s })),
        subtitles: [],
      }),
    ];
    const expected = [{ 'User-Agent': DEFAULT_USER_AGENT }, { 'User-Agent': 'Source/1.0' }];
    assert.deepEqual(sources.map((s) => buildExpoVideoSource(s).headers), [...expected, ...expected]);
  });

  it('T2.7 saves per-plugin settings in SQLite and passes them to Nuvio runtime', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvstream-phase2-'));
    const { db, close } = openTestDrizzleDb(path.join(dir, 'test.db'));
    const store = new PluginStore(db);
    try {
      savePluginSettings(store, 'nuvio-1', { apiKey: 'secret-value', region: 'US' });
      assert.deepEqual(getPluginSettings(store, 'nuvio-1'), { apiKey: 'secret-value', region: 'US' });

      let receivedJson = '';
      await resolveSources(
        { kind: 'tmdb', id: 1, type: 'movie' },
        {
          plugins: [makeInstalled('nuvio-1', 'N1', 'nuvio')],
          onEvent: () => undefined,
          runtime: {
            getPluginSettings: (id) => getPluginSettings(store, id),
            loadCloudstreamLinks: async () => ({ provider: '', hasDownloadSupport: false, links: [], subtitles: [] }),
            async runNuvio(_plugin, _id, _type, _s, _e, settingsJson) {
              receivedJson = settingsJson;
              return '[]';
            },
          },
        },
      );
      assert.equal(receivedJson, JSON.stringify({ apiKey: 'secret-value', region: 'US' }));
    } finally {
      close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('T2.9 redacts known secrets, tokens, cookies and URL queries from logs and errors', async () => {
    const secret = 'tmdb_super_secret_9999';
    const text = `Failed GET https://api.example/v3/movie?api_key=${secret}&foo=bar Authorization: Bearer abc.def.ghi cookie=sess123`;
    const redacted = redactSecrets(text, [secret]);
    assert.ok(!redacted.includes(secret));
    assert.ok(!redacted.includes('abc.def.ghi'));
    assert.ok(!redacted.includes('sess123'));
    assert.ok(!redacted.includes('foo=bar'));
    assert.equal(redactUrl('https://cdn.example/a.m3u8?token=xyz#frag'), 'https://cdn.example/a.m3u8?[redacted]');
    assert.deepEqual(
      redactHeaders({ Authorization: 'Bearer xyz', Referer: 'https://ok.test', Cookie: 'a=b' }),
      { Authorization: '[redacted]', Referer: 'https://ok.test', Cookie: '[redacted]' },
    );

    const p = makeInstalled('n-secret', 'Secret', 'nuvio');
    const res = await resolveSources(
      { kind: 'tmdb', id: 1, type: 'movie' },
      {
        plugins: [p],
        knownSecrets: [secret],
        onEvent: () => undefined,
        runtime: {
          getPluginSettings: () => ({}),
          loadCloudstreamLinks: async () => ({ provider: '', hasDownloadSupport: false, links: [], subtitles: [] }),
          async runNuvio() {
            throw new Error(`boom ${secret} https://x.test/p?k=${secret}`);
          },
        },
      },
    );
    const errText = res.providers[0]?.error ?? '';
    assert.ok(!errText.includes(secret), `secret leaked: ${errText}`);
  });

  it('TMDB client converts IMDb IDs and fetches details + seasons against local server', async () => {
    const server = http.createServer((req, res) => {
      res.setHeader('Content-Type', 'application/json');
      const url = req.url ?? '';
      if (url.startsWith('/find/tt0903747')) {
        res.end(JSON.stringify({ movie_results: [], tv_results: [{ id: 1396 }] }));
      } else if (url.startsWith('/tv/1396/season/1')) {
        res.end(JSON.stringify({ episodes: [{ episode_number: 1, season_number: 1, name: 'Pilot', overview: '' }] }));
      } else if (url.startsWith('/tv/1396')) {
        res.end(
          JSON.stringify({
            id: 1396,
            name: 'Breaking Bad',
            first_air_date: '2008-01-20',
            overview: 'Drama',
            external_ids: { imdb_id: 'tt0903747' },
            seasons: [{ season_number: 1, name: 'Season 1', episode_count: 7 }],
            alternative_titles: { results: [{ title: 'BB' }] },
            genres: [{ name: 'Drama' }],
          }),
        );
      } else {
        res.statusCode = 404;
        res.end('{}');
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const { port } = server.address() as AddressInfo;
      const client = new TmdbClient({ apiKey: 'test-key-1234', baseUrl: `http://127.0.0.1:${port}` });
      assert.deepEqual(await client.findByImdbId('tt0903747'), { id: 1396, mediaType: 'tv', imdbId: 'tt0903747' });
      const details = await client.getDetails(1396, 'tv');
      assert.equal(details.title, 'Breaking Bad');
      assert.equal(details.year, 2008);
      assert.equal(details.imdbId, 'tt0903747');
      assert.deepEqual(details.alternativeTitles, ['BB']);
      const eps = await client.getSeason(1396, 1);
      assert.equal(eps[0]?.name, 'Pilot');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
describe('C1.4 Nuvio sizes and proxy headers', () => {
  const normalize = (entries: object[]) => normalizeNuvioStreams('p', 'P', JSON.stringify(entries));

  it('reads text, number and behaviorHints sizes', () => {
    const url = 'https://cdn.test/v.mp4';
    const sizes = normalize([
      { url, size: '1.5 GB' },
      { url, size: '700MB' },
      { url, size: '1,4 GiB' },
      { url, sizeBytes: 1234 },
      { url, size: 'unknown', behaviorHints: { videoSize: 5678 } },
      { url, size: '1-2 GB' },
      { url, size: -5 },
      { infoHash: 'a'.repeat(40), size: '2 GB' },
    ]).map((s) => s.sizeBytes);
    assert.deepEqual(sizes, [
      1.5 * 1024 ** 3, 700 * 1024 ** 2, Math.round(1.4 * 1024 ** 3), 1234, 5678, undefined, undefined, 2 * 1024 ** 3,
    ]);
  });

  it('sends proxy headers, with explicit headers winning', () => {
    const [source] = normalize([
      {
        url: 'https://cdn.test/v.mp4',
        headers: { referer: 'https://own.test' },
        behaviorHints: { proxyHeaders: { request: { Referer: 'https://proxy.test', Origin: 'https://proxy.test' } } },
      },
    ]);
    assert.deepEqual(source!.headers, {
      Origin: 'https://proxy.test',
      referer: 'https://own.test',
      'User-Agent': DEFAULT_USER_AGENT,
    });
  });
});
