import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { openTestDrizzleDb } from '../../plugins/__tests__/helpers.ts';
import { PluginStore } from '../../plugins/database.ts';
import type { CloudstreamSearchItem } from '../../sources/types.ts';
import { linkData } from '../cloudstream-match.ts';
import { episodesOfDub } from '../dub.ts';
import { clearMatchChoice, getSavedMatch, saveMatchChoice } from '../match-store.ts';
import { matchEpisode, matchTitleToCandidates, normalizeTitle } from '../matcher.ts';

function cand(
  name: string,
  type: string | null,
  year: number | null,
  url = 'https://cs.test/item',
): CloudstreamSearchItem {
  return { name, url, apiName: 'CS', type, posterUrl: null, year };
}

type LabelledCase = {
  id: string;
  query: {
    id: number;
    mediaType: 'movie' | 'tv';
    title: string;
    year: number | null;
    alternativeTitles?: string[];
  };
  candidates: CloudstreamSearchItem[];
  expectedKind: 'match' | 'possible' | 'none';
  expectedUrl?: string;
};

function build240LabelledCases(): LabelledCase[] {
  const cases: LabelledCase[] = [];

  // 60 exact matches (mixed case, punctuation, diacritics)
  const baseTitles = [
    'Café Society',
    'Amélie',
    'Spider-Man: No Way Home',
    'Dune: Part Two',
    "Schindler's List",
    'Breaking Bad',
    'Attack on Titan',
    'Léon: The Professional',
    'WALL·E',
    'Se7en',
  ];
  for (let i = 0; i < 60; i++) {
    const title = baseTitles[i % baseTitles.length]!;
    const mediaType = i % 2 === 0 ? 'movie' : 'tv';
    const year = 1995 + (i % 30);
    const variant = i % 3 === 0 ? title.toUpperCase() : i % 3 === 1 ? normalizeTitle(title) : `${title}!`;
    const url = `https://cs.test/exact/${i}`;
    cases.push({
      id: `exact-${i}`,
      query: { id: 1000 + i, mediaType, title, year },
      candidates: [cand(variant, mediaType === 'movie' ? 'Movie' : 'TvSeries', year, url)],
      expectedKind: 'match',
      expectedUrl: url,
    });
  }

  // 40 alternative-title matches
  for (let i = 0; i < 40; i++) {
    const year = 2000 + (i % 25);
    const url = `https://cs.test/alt/${i}`;
    cases.push({
      id: `alt-${i}`,
      query: {
        id: 2000 + i,
        mediaType: 'tv',
        title: `Original Show ${i}`,
        year,
        alternativeTitles: [`Alt Title ${i}`],
      },
      candidates: [cand(`Alt Title ${i}`, 'Anime', year, url)],
      expectedKind: 'match',
      expectedUrl: url,
    });
  }

  // 40 possible matches (missing year or off by 1)
  for (let i = 0; i < 40; i++) {
    const year = 2010 + (i % 15);
    const candYear = i % 2 === 0 ? null : year + (i % 4 === 1 ? 1 : -1);
    cases.push({
      id: `possible-year-${i}`,
      query: { id: 3000 + i, mediaType: 'movie', title: `Film ${i}`, year },
      candidates: [cand(`Film ${i}`, 'Movie', candYear, `https://cs.test/pos/${i}`)],
      expectedKind: 'possible',
    });
  }

  // 40 possible matches (ambiguous multiple candidates)
  for (let i = 0; i < 40; i++) {
    const year = 2012 + (i % 10);
    cases.push({
      id: `ambiguous-${i}`,
      query: { id: 4000 + i, mediaType: 'movie', title: `Dup ${i}`, year },
      candidates: [
        cand(`Dup ${i}`, 'Movie', year, `https://cs.test/dup/${i}/a`),
        cand(`Dup ${i}`, 'Movie', year, `https://cs.test/dup/${i}/b`),
      ],
      expectedKind: 'possible',
    });
  }

  // 30 non-matches (wrong year by >= 2)
  for (let i = 0; i < 30; i++) {
    const year = 2020;
    cases.push({
      id: `wrong-year-${i}`,
      query: { id: 5000 + i, mediaType: 'movie', title: `Remake ${i}`, year },
      candidates: [cand(`Remake ${i}`, 'Movie', year - 5, `https://cs.test/old/${i}`)],
      expectedKind: 'none',
    });
  }

  // 30 non-matches (wrong type or unrelated title)
  for (let i = 0; i < 30; i++) {
    cases.push({
      id: `wrong-type-or-title-${i}`,
      query: { id: 6000 + i, mediaType: 'movie', title: `Title ${i}`, year: 2021 },
      candidates: [
        i % 2 === 0
          ? cand(`Title ${i}`, 'TvSeries', 2021, `https://cs.test/tv/${i}`)
          : cand(`Unrelated ${i}`, 'Movie', 2021, `https://cs.test/other/${i}`),
      ],
      expectedKind: 'none',
    });
  }

  return cases;
}

describe('Phase 5 TMDB-to-CloudStream matching', () => {
  it('T5.1-T5.3 passes 240 labelled cases with 0 wrong auto-matches and meets baseline rate', () => {
    const cases = build240LabelledCases();
    assert.ok(cases.length >= 200, `expected >= 200 cases, got ${cases.length}`);

    let autoMatches = 0;
    let wrongAutoMatches = 0;

    for (const c of cases) {
      const outcome = matchTitleToCandidates(c.query, c.candidates);
      if (outcome.kind === 'match') {
        autoMatches++;
        if (c.expectedKind !== 'match' || outcome.candidate.url !== c.expectedUrl) {
          wrongAutoMatches++;
        }
      }
      assert.equal(outcome.kind, c.expectedKind, `case ${c.id} mismatch`);
    }

    assert.equal(wrongAutoMatches, 0, 'Automatic matches must have zero wrong results');
    const autoRate = autoMatches / cases.length;
    assert.ok(autoRate >= 0.4, `auto match rate dropped below baseline: ${autoRate}`);
  });

  it('T5.4 saves, retrieves, updates and clears user match choice in SQLite', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvstream-phase5-'));
    const { db, close } = openTestDrizzleDb(path.join(dir, 'test.db'));
    const store = new PluginStore(db);
    try {
      assert.equal(getSavedMatch(store, 603, 'movie', 'cs-1'), null);
      saveMatchChoice(store, {
        tmdbId: 603,
        mediaType: 'movie',
        pluginId: 'cs-1',
        url: 'https://cs.test/matrix-1999',
        name: 'The Matrix',
      });
      assert.equal(getSavedMatch(store, 603, 'movie', 'cs-1')?.url, 'https://cs.test/matrix-1999');

      // Update choice
      saveMatchChoice(store, {
        tmdbId: 603,
        mediaType: 'movie',
        pluginId: 'cs-1',
        url: 'https://cs.test/matrix-remaster',
        name: 'The Matrix Remastered',
      });
      assert.equal(getSavedMatch(store, 603, 'movie', 'cs-1')?.url, 'https://cs.test/matrix-remaster');

      // Clear choice
      clearMatchChoice(store, 603, 'movie', 'cs-1');
      assert.equal(getSavedMatch(store, 603, 'movie', 'cs-1'), null);
    } finally {
      close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('T5.5 matches exact episode or asks when season numbering differs', () => {
    const episodes = [
      { name: 'Ep 1', season: 1, episode: 1, data: 'd1', posterUrl: null, description: null },
      { name: 'Ep 2', season: 1, episode: 2, data: 'd2', posterUrl: null, description: null },
    ];
    const hit = matchEpisode(1, 2, episodes);
    assert.equal(hit.kind, 'match');
    assert.equal(hit.episode.data, 'd2');

    const ask = matchEpisode(2, 1, episodes);
    assert.equal(ask.kind, 'ask');
    assert.equal(ask.episodes.length, 1);
  });

  it('C1.1 matches one of subbed and dubbed episodes with the same number, subbed first', () => {
    const ep = (dub: 'subbed' | 'dubbed' | null, season: number | null, data: string) => ({
      name: null, season, episode: 2, data, posterUrl: null, description: null, dub,
    });
    const matched = (episodes: ReturnType<typeof ep>[]) => {
      const result = matchEpisode(1, 2, episodes);
      return result.kind === 'match' ? result.episode.data : null;
    };
    assert.equal(matched([ep('dubbed', 1, 'dub'), ep('subbed', 1, 'sub')]), 'sub');
    assert.equal(matched([ep('dubbed', 1, 'dub'), ep(null, 1, 'plain')]), 'plain');
    assert.equal(matched([ep('dubbed', 1, 'dub')]), 'dub');
    assert.equal(matched([ep('subbed', 1, 'a'), ep('subbed', 1, 'b'), ep('dubbed', 1, 'dub')]), null);
    assert.equal(matched([ep(null, 1, 'a'), ep(null, 1, 'b')]), null);

    // The same when the provider gives no season numbers.
    const query = { id: 1, mediaType: 'tv' as const, title: 'Show', year: null, season: 1, episode: 2 };
    const item = cand('Show', 'Anime', null);
    const page = (episodes: ReturnType<typeof ep>[], type = 'Anime') => ({
      provider: 'CS', hasDownloadSupport: true, name: 'Show', url: item.url, posterUrl: null,
      plot: null, year: null, type, dataUrl: null, episodes,
    });
    assert.equal(linkData(query, item, page([ep('dubbed', null, 'dub'), ep('subbed', null, 'sub')])), 'sub');
    assert.equal(linkData(query, item, page([ep('dubbed', null, 'dub')])), 'dub');
    assert.equal(linkData(query, item, page([ep(null, null, 'a'), ep(null, null, 'b')])), null);

    // An anime film listed as one episode per dub.
    const film = { id: 2, mediaType: 'movie' as const, title: 'Show', year: null };
    const both = [ep('dubbed', null, 'dub'), ep('subbed', null, 'sub')];
    assert.equal(linkData(film, item, page(both, 'AnimeMovie')), 'sub');
    assert.equal(linkData(film, item, page(both, 'Anime')), null);
  });

  it('lists only the chosen dub', () => {
    const ep = (dub: 'subbed' | 'dubbed' | null, episode: number) => ({
      name: null, season: null, episode, data: `${dub}${episode}`, posterUrl: null, description: null, dub,
    });
    const all = [ep(null, 1), ep(null, 3), ep('subbed', 1), ep('subbed', 2), ep('dubbed', 1)];
    const data = (dub: 'subbed' | 'dubbed') => episodesOfDub(all, dub).map((e) => e.data);
    assert.deepEqual(data('subbed'), ['null3', 'subbed1', 'subbed2']);
    assert.deepEqual(data('dubbed'), ['null3', 'dubbed1']);
  });
});
