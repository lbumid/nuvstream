import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { FAVORITES_ID, getListItems, getLists } from '../../library/lists.repository.ts';
import { listProgressFor, saveWatchProgress } from '../../library/watch-progress.repository.ts';
import { getResumePosition } from '../../player/resume-store.ts';
import { openTestDrizzleDb } from '../../plugins/__tests__/helpers.ts';
import { PluginStore } from '../../plugins/database.ts';
import { importLists, importProgress, importRepositories } from '../apply.ts';
import { matchTitles, type TmdbLookup } from '../match.ts';
import { BackupError, type BackupTitle, decodeEpisodeId, parseBackup } from '../parse.ts';
import { runImport } from '../run.ts';

const MOVIE = 1000;
const SHOW = -2_000_000_000;
const j = JSON.stringify;

const entry = (name: string, type: string, year?: number, ids?: object) =>
  j({ name, type, year, url: 'https://site.test/x', apiName: 'Test', ...(ids ? { syncData: { simkl: j(ids) } } : {}) });

const strings = (): Record<string, string> => ({
  REPOSITORIES_KEY: j([
    { name: 'One', url: 'https://one.test/repo.json' },
    { name: 'Two', url: 'https://two.test/repo.json?key=secret' },
    { name: 'Bad', url: 7 },
  ]),
  [`0/result_favorites_state_data/${MOVIE}`]: entry('Paper Lantern', 'Movie', 2001, { Imdb: 'tt0000001' }),
  [`0/result_watch_state/${SHOW}`]: '4',
  [`0/result_watch_state_data/${SHOW}`]: entry('Salt Harbour', 'TvSeries', 2010),
  [`download_header_cache/${SHOW}`]: entry('Salt Harbour', 'TvSeries'),
  [`0/video_pos_dur/${MOVIE}`]: j({ position: 60_000, duration: 600_000 }),
  // Season 1 episode 2 has no time of its own; episode 3 is the one last watched.
  [`0/video_pos_dur/${SHOW + 100_003}`]: j({ position: 30_000, duration: 300_000 }),
  [`0/video_pos_dur/${SHOW + 100_004}`]: j({ position: 90_000, duration: 300_000 }),
  [`0/result_resume_watching_2/${SHOW}`]: j({
    parentId: SHOW, episodeId: SHOW + 100_004, season: 1, episode: 3, updateTime: 1_700_000_005_000, isFromDownload: false,
  }),
  // A second account with less data.
  '1/result_favorites_state_data/9': entry('Other Account', 'Movie', 2000),
});

const file = (values: Record<string, unknown>) => j({ datastore: { _String: values }, settings: {} });

const tmdb: TmdbLookup = {
  findByImdbId: async (imdbId) => ({ id: 11, mediaType: 'movie', imdbId }),
  requestJson: async <T>(route: string) =>
    (route === '/movie/11'
      ? { id: 11, title: 'Paper Lantern', poster_path: '/p.jpg' }
      : { results: [{ id: 22, name: 'Salt Harbour', first_air_date: '2010-03-01' }] }) as T,
};

async function withDb(run: (db: ReturnType<typeof openTestDrizzleDb>['db'], store: PluginStore) => Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvstream-cs-'));
  const { db, close } = openTestDrizzleDb(path.join(dir, 'test.db'));
  try {
    await run(db, new PluginStore(db));
  } finally {
    close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('CloudStream backup', () => {
  it('C5.1 reads repositories, titles and progress', () => {
    const backup = parseBackup(file(strings()));
    assert.deepEqual(backup.repositories.map((r) => r.name), ['One', 'Two']);
    assert.equal(backup.accounts, 2);
    assert.equal(backup.skipped, 1);
    assert.deepEqual(
      backup.titles.map((t) => [t.name, t.type, t.year, t.imdbId, t.favorite, t.list]),
      [
        ['Paper Lantern', 'movie', 2001, 'tt0000001', true, null],
        ['Salt Harbour', 'tv', 2010, null, false, 'Plan to watch'],
      ],
    );
    assert.deepEqual(
      backup.progress.map((p) => [p.titleId, p.season, p.episode, p.position, p.updatedAt]),
      [
        [MOVIE, null, null, 60, null],
        [SHOW, 1, 2, 30, null],
        [SHOW, 1, 3, 90, 1_700_000_005_000],
      ],
    );
  });

  it('C5.2 refuses damaged and unrelated files', () => {
    for (const content of ['', '{"datastore":', 'hello', '[]', '{"a":1}', j({ datastore: [], settings: {} })]) {
      assert.throws(() => parseBackup(content), BackupError);
    }
    assert.throws(() => parseBackup(' '.repeat(21 * 1024 * 1024)), /too large/);
  });

  it('leaves out broken entries and keeps the rest', () => {
    const backup = parseBackup(
      file({
        ...strings(),
        REPOSITORIES_KEY: 'not json',
        '0/result_favorites_state_data/2': '{',
        '0/result_favorites_state_data/3': j({ name: 5 }),
        '0/video_pos_dur/4': j({ position: 'x', duration: 10 }),
        '0/result_watch_state/5': '99',
        '0/result_resume_watching_2/6': 'null',
      }),
    );
    assert.equal(backup.repositories.length, 0);
    assert.equal(backup.titles.length, 2);
    assert.equal(backup.progress.length, 3);
    assert.equal(backup.skipped, 6);
  });

  it('decodes series and anime episode ids', () => {
    assert.deepEqual(decodeEpisodeId(5 + 200_008, 5, false), { season: 2, episode: 7 });
    assert.deepEqual(decodeEpisodeId(5 + 1_020_007, 5, true), { season: 2, episode: 7 });
    assert.equal(decodeEpisodeId(5 + 7, 5, true), null);
  });

  it('C5.3 importing twice changes nothing, and newer progress wins', () =>
    withDb(async (db, store) => {
      const backup = parseBackup(file(strings()));
      const { matched } = await matchTitles(backup.titles, tmdb);
      const run = () => ({
        lists: importLists(db, backup.titles, matched),
        progress: importProgress(db, store, backup.progress, matched),
      });
      const state = () => ({
        lists: getLists(db).map((l) => [l.name, getListItems(db, l.id)]),
        movie: listProgressFor(db, 'tmdb:movie:11'),
        show: listProgressFor(db, 'tmdb:tv:22'),
      });
      // Watched here after the backup was made, and here without the backup knowing when.
      const here = { mediaKey: 'tmdb:tv:22', title: 'Salt Harbour', posterUrl: null, episodeLine: null, pluginId: null, pageUrl: null };
      saveWatchProgress(db, { ...here, resumeKey: 'tmdb:tv:22:s1e3', position: 200, duration: 300, updatedAt: 1_700_000_009_000 });

      assert.deepEqual(run(), { lists: { added: 2, already: 0 }, progress: { added: 2, kept: 1 } });
      const first = state();
      assert.deepEqual(run(), { lists: { added: 0, already: 2 }, progress: { added: 0, kept: 3 } });
      assert.deepEqual(state(), first);
      assert.deepEqual(first.lists.map(([name]) => name), ['Watch Later', 'Favorites', 'Plan to watch']);
      assert.equal(getListItems(db, FAVORITES_ID)[0]?.titleId, 11);
      assert.equal(first.show[0]?.position, 200);
      assert.equal(getResumePosition(store, 'tmdb:movie:11'), 60);

      // An entry with a time replaces older progress here; one without never does.
      saveWatchProgress(db, { ...here, resumeKey: 'tmdb:tv:22:s1e3', position: 10, duration: 300, updatedAt: 1_700_000_001_000 });
      saveWatchProgress(db, { ...here, resumeKey: 'tmdb:tv:22:s1e2', position: 10, duration: 300, updatedAt: 1 });
      run();
      const positions = new Map(listProgressFor(db, 'tmdb:tv:22').map((p) => [p.resumeKey, p.position]));
      assert.equal(positions.get('tmdb:tv:22:s1e3'), 90);
      assert.equal(positions.get('tmdb:tv:22:s1e2'), 10);
    }));

  it('one failing repository does not stop the others, and shows its host only', async () => {
    const saved = [{ url: 'https://one.test/repo.json' }];
    const result = await importRepositories(
      [...parseBackup(file(strings())).repositories, { name: 'Three', url: 'https://three.test/repo.json' }],
      {
        listRepositories: () => saved,
        addRepository: async (url) => {
          if (url.includes('two')) throw new Error(`failed ${url}`);
          saved.push({ url });
          return { url };
        },
      },
    );
    assert.deepEqual(result, { added: 1, already: 1, failed: ['two.test'] });
  });
});

describe('matching', () => {
  const title = (name: string, year: number | null, extra: Partial<BackupTitle> = {}): BackupTitle => ({
    id: 1, name, type: 'movie', year, imdbId: null, tmdbId: null, favorite: true, list: null, ...extra,
  });
  const search = (...years: string[]): TmdbLookup => ({
    findByImdbId: async () => null,
    requestJson: async <T>() =>
      ({ results: years.map((y, i) => ({ id: i + 1, title: 'Glass Orchard', release_date: `${y}-01-01` })) }) as T,
  });
  const matched = async (t: BackupTitle, lookup: TmdbLookup) => (await matchTitles([t], lookup)).matched.get(t.id)?.id ?? null;

  it('wants the same year, or a single title when the year is unknown', async () => {
    assert.equal(await matched(title('Glass Orchard', 1999), search('2000', '1999')), 2);
    assert.equal(await matched(title('Glass Orchard', 1999), search('2000')), null);
    assert.equal(await matched(title('Glass Orchard', 1999), search('1999', '1999')), null);
    assert.equal(await matched(title('Glass Orchard', null), search('2000')), 1);
    assert.equal(await matched(title('Glass Orchard', null), search('2000', '1999')), null);
    assert.equal(await matched(title('Glass Orchards', 2000), search('2000')), null);
    assert.equal(await matched(title('Glass Orchard', 2000, { type: null }), search('2000')), null);
  });

  it('lists what it cannot match or ask about, and stops on a rejected key', async () => {
    const failing = (code: string): TmdbLookup => ({
      findByImdbId: async () => null,
      requestJson: async () => {
        throw Object.assign(new Error('x'), { code });
      },
    });
    assert.deepEqual((await matchTitles([title('Nothing', 2000)], search())).unmatched, ['Nothing']);
    assert.deepEqual((await matchTitles([title('Offline', 2000)], failing('TMDB_NETWORK_ERROR'))).unchecked, ['Offline']);
    assert.equal((await matchTitles([title('Denied', 2000)], failing('TMDB_UNAUTHORIZED'))).keyRejected, true);
  });

  it('without a TMDB key only repositories are imported', () =>
    withDb(async (db, store) => {
      const added: string[] = [];
      const manager = {
        listRepositories: () => added.map((url) => ({ url })),
        addRepository: async (url: string) => (added.push(url), { url }),
      };
      const all = { repositories: true, lists: true, progress: true };
      const result = await runImport(parseBackup(file(strings())), all, { manager, store, db, tmdb: null });
      assert.deepEqual(result, { lines: ['Repositories: 2 added, 0 already there.'], problems: [] });
      assert.deepEqual(getLists(db).flatMap((l) => getListItems(db, l.id)), []);
      assert.deepEqual(listProgressFor(db, 'tmdb:movie:11'), []);
    }));
});
