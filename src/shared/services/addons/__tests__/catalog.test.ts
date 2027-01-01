import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { findDownload } from '../../downloads/library.ts';
import type { DownloadRecord } from '../../downloads/types.ts';
import { episodeAfter } from '../../player/next-episode.ts';
import { addonEpisodes, addonPlayable, atEpisode } from '../../player/series.ts';
import { resolveSources, type SourceResolverRuntime } from '../../sources/source-resolver.ts';
import type { MediaRef } from '../../sources/types.ts';
import { extractMediaIds } from '../../sync/media-ids.ts';
import {
  addonMediaKey,
  catalogTitle,
  createLimit,
  homeCatalogs,
  loadCatalog,
  parseAddonMediaKey,
  parseCatalog,
  searchCatalogs,
  titleTarget,
} from '../catalog.ts';
import { parseAddonManifest } from '../manifest.ts';
import { loadMeta, parseMeta, singleVideoId } from '../meta.ts';
import type { Addon } from '../store.ts';
import { addonId, extraSegment } from '../url.ts';

const addon = (host: string, extra: object = {}): Addon => ({
  id: addonId(`https://${host}/manifest.json`),
  manifestUrl: `https://${host}/manifest.json`,
  name: host,
  logo: null,
  manifest: parseAddonManifest({ id: host, types: ['series', 'movie'], resources: ['stream', 'meta'], ...extra })!,
  enabled: true,
  lastError: null,
});

const runtime = (extra: Partial<SourceResolverRuntime>): SourceResolverRuntime => ({
  runNuvio: async () => '[]',
  loadCloudstreamLinks: async () => ({ provider: '', hasDownloadSupport: true, links: [], subtitles: [] }),
  getPluginSettings: () => ({}),
  ...extra,
});

describe('C3 add-on catalogs and details', () => {
  const catalogs = [
    { type: 'movie', id: 'top', name: 'Top', extra: [{ name: 'search' }, { name: 'skip' }] },
    { type: 'series', id: 'genre', extra: [{ name: 'genre', isRequired: true, options: ['A', 5] }] },
    { type: 'movie', id: 'find', extraRequired: ['search'], extraSupported: ['search', 'skip'] },
    { type: 'movie' },
    7,
  ];

  it('reads catalogs in both forms and picks them for Home and search', () => {
    const one = addon('one.test', { catalogs });
    const [top, genre, find] = one.manifest!.catalogs;
    assert.equal(one.manifest!.catalogs.length, 3);
    assert.deepEqual(genre!.extra, [{ name: 'genre', isRequired: true, options: ['A'] }]);
    assert.deepEqual(find!.extra.map((e) => [e.name, e.isRequired]), [['search', true], ['skip', false]]);
    assert.equal(catalogTitle(top!), 'Top · Movies');
    assert.deepEqual(homeCatalogs([one]).map((c) => c.catalog.id), ['top']);
    assert.deepEqual(searchCatalogs([one]).map((c) => c.catalog.id), ['top', 'find']);
    assert.deepEqual(homeCatalogs([{ ...one, enabled: false }]), []);
  });

  it('builds extras paths and reads catalog pages', async () => {
    assert.equal(extraSegment([['search', "a & b/c=?'"], ['skip', 100]]), 'search=a%20%26%20b%2Fc%3D%3F%27&skip=100');
    const one = addon('one.test', { catalogs });
    let asked = '';
    const page = await loadCatalog(one, one.manifest!.catalogs[0]!, [['skip', 20]], async (url) => {
      asked = url;
      return {
        metas: [
          { id: 'tt1', name: 'One', poster: 'https://img.test/1.jpg', releaseInfo: '2001-2003' },
          { id: 'x', type: 'anime', name: 'Two', poster: 'file:///a' },
          { id: 5, name: 'No' },
          null,
        ],
      };
    });
    assert.equal(asked, 'https://one.test/catalog/movie/top/skip=20.json');
    assert.equal(page.count, 4);
    assert.deepEqual(page.items, [
      { id: 'tt1', type: 'movie', name: 'One', poster: 'https://img.test/1.jpg', year: '2001' },
      { id: 'x', type: 'anime', name: 'Two', poster: null, year: null },
    ]);
    const many = { metas: Array.from({ length: 150 }, (_, i) => ({ id: `${i}`, name: 'n' })) };
    assert.equal(parseCatalog(many, 'movie').items.length, 100);
    assert.deepEqual(parseCatalog({ metas: 'no' }, 'movie'), { items: [], count: 0 });
  });

  it('limits what runs at once and skips what was aborted', async () => {
    const limit = createLimit(2);
    let running = 0;
    let most = 0;
    const task = async () => {
      most = Math.max(most, ++running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
    };
    await Promise.all(Array.from({ length: 5 }, () => limit(task)));
    assert.equal(most, 2);
    const old = new AbortController();
    const hanging = limit(() => new Promise(() => {}), old.signal);
    old.abort();
    await assert.rejects(hanging);
    await assert.rejects(limit(async () => assert.fail('started'), old.signal), /Cancelled/);
  });

  it('opens a title by its id', () => {
    assert.deepEqual(titleTarget('tt12'), { kind: 'imdb', imdbId: 'tt12' });
    assert.deepEqual(titleTarget('tmdb:12'), { kind: 'tmdb', tmdbId: 12 });
    for (const id of ['tt12:1:2', 'tmdb:', 'kitsu:12', 'ttx']) assert.equal(titleTarget(id).kind, 'addon');
  });

  it('reads details of series and single videos', async () => {
    const series = parseMeta({
      meta: {
        name: 'Show',
        releaseInfo: '2010-',
        videos: [
          { id: 's', season: 0, episode: 1 },
          { id: 'b', season: 1, number: 2, title: 'Second', thumbnail: 'ftp://x' },
          { id: 'a', season: 1, episode: 1, name: 'First' },
          { id: 'a' },
          {},
        ],
      },
    })!;
    assert.deepEqual(series.videos.map((v) => v.id), ['a', 'b', 's']);
    assert.deepEqual([series.year, series.videos[0]!.title, series.videos[1]!.thumbnail], ['2010', 'First', null]);
    assert.equal(singleVideoId(series, 'series', 'id'), null);
    assert.equal(singleVideoId(series, 'channel', 'id'), null);

    const film = parseMeta({ meta: { name: 'Film' } })!;
    assert.equal(singleVideoId(film, 'movie', 'x:1'), 'x:1');
    assert.equal(singleVideoId(film, 'series', 'x:1'), null);
    assert.equal(singleVideoId({ ...film, defaultVideoId: 'v' }, 'tv', 'x:1'), 'v');
    assert.equal(parseMeta({ meta: {} }), null);
    const huge = { meta: { name: 'n', videos: Array.from({ length: 6000 }, (_, i) => ({ id: `${i}` })) } };
    assert.equal(parseMeta(huge)!.videos.length, 5000);

    const [list, details] = [addon('list.test', { resources: ['catalog'] }), addon('details.test')];
    const found = await loadMeta([list, details], list.id, 'movie', 'x:1', async () => ({ meta: { name: 'Film' } }));
    assert.equal(found.addon.id, details.id);
    await assert.rejects(loadMeta([list], list.id, 'movie', 'x:1', async () => ({})), /No enabled add-on/);
  });

  it('asks every add-on for an add-on video, and reads streams in its details', async () => {
    const owner = addon('owner.test');
    const addons = [
      owner,
      addon('other.test', { resources: ['stream'] }),
      addon('broken.test', { resources: ['stream'] }),
      addon('wrong.test', { resources: [{ name: 'stream', idPrefixes: ['tt'] }] }),
    ];
    const asked: string[] = [];
    const ref: MediaRef = { kind: 'addon', addonId: owner.id, type: 'series', id: 'v:2', metaId: 'show' };
    const { sources, providers } = await resolveSources(ref, {
      plugins: [],
      onEvent: () => {},
      runtime: runtime({
        listAddons: () => addons,
        loadAddon: async (url) => {
          asked.push(url);
          if (url.includes('broken')) throw new Error(`boom ${url}`);
          if (url.includes('/meta/')) {
            return { meta: { videos: [{ id: 'v:2', streams: [{ url: 'https://files.test/in.mp4' }] }] } };
          }
          if (url.includes('owner')) throw new Error('down');
          return { streams: [{ url: 'https://files.test/other.mp4' }] };
        },
      }),
    });
    assert.deepEqual(asked.sort(), [
      'https://broken.test/stream/series/v%3A2.json',
      'https://other.test/stream/series/v%3A2.json',
      'https://owner.test/meta/series/show.json',
      'https://owner.test/stream/series/v%3A2.json',
    ]);
    assert.equal(sources.length, 2);
    assert.deepEqual(
      providers.map((p) => [p.provider, p.status]).sort(),
      [['broken.test', 'failed'], ['other.test', 'found'], ['owner.test', 'found']],
    );
    assert.ok(!JSON.stringify(providers).includes('boom'));
  });

  it('matches downloads, resume keys and episodes of an add-on title', () => {
    const source = { addonId: addon('owner.test').id, type: 'series', metaId: 'kitsu:1' };
    const video = (id: string, episode: number) => ({ id, title: '', season: 1, episode, released: null, thumbnail: null });
    const series = { kind: 'addon' as const, ...source, videos: [video('kitsu:1:1', 1), video('kitsu:1:2', 2)], videoId: 'kitsu:1:1' };
    const [first, second] = addonEpisodes(series);
    assert.equal(episodeAfter(addonEpisodes(series))!.resumeKey, second!.resumeKey);
    assert.equal(atEpisode(series, second!).kind === 'addon' && addonEpisodes(atEpisode(series, second!) as typeof series)[1]!.current, true);
    assert.equal(first!.resumeKey, addonPlayable(source, 'kitsu:1:1').resumeKey);

    const key = addonMediaKey(source.addonId, source.type, source.metaId);
    assert.deepEqual(parseAddonMediaKey(key), source);
    assert.equal(parseAddonMediaKey('tmdb:tv:5'), null);

    const record = { id: '1', status: 'completed', mediaRef: first!.ref } as DownloadRecord;
    assert.equal(findDownload([record], addonPlayable(source, 'kitsu:1:1').ref)?.id, '1');
    assert.equal(findDownload([record], second!.ref), null);
    assert.equal(findDownload([record], { ...first!.ref, kind: 'addon', addonId: 'addon:00', type: 'series', id: 'kitsu:1:1', metaId: 'kitsu:1' }), null);
    assert.equal(findDownload([record], { kind: 'tmdb', id: 1, type: 'tv' }), null);

    const ids = extractMediaIds({ title: 'T', imdbId: 'tt1', ref: second!.ref });
    assert.deepEqual([ids?.kind, ids?.kind === 'episode' && ids.episode], ['episode', 2]);
  });
});
