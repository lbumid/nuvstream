import assert from 'node:assert/strict';
import test from 'node:test';

import { type AniListMedia, aniSkipSegments, animeSkipSegments, pickAnime, splitSeason } from '../anime-skip.ts';

const media = (id: number, english: string | null, romaji: string, episodes: number | null = 24, format = 'TV'): AniListMedia => ({
  id,
  idMal: id,
  format,
  episodes,
  title: { english, romaji },
});

test('reads the season out of a title', () => {
  assert.deepEqual(splitSeason('Jujutsu Kaisen 2nd Season'), { name: 'jujutsu kaisen', season: 2 });
  assert.deepEqual(splitSeason('JUJUTSU KAISEN Season 2'), { name: 'jujutsu kaisen', season: 2 });
  assert.deepEqual(splitSeason('Overlord III'), { name: 'overlord', season: 3 });
  assert.deepEqual(splitSeason('Frieren: Beyond Journey’s End'), { name: 'frieren beyond journey s end', season: 1 });
});

test('picks the entry of the right season, and none rather than a wrong one', () => {
  const found = [
    media(1, 'JUJUTSU KAISEN', 'Jujutsu Kaisen'),
    media(2, 'JUJUTSU KAISEN Season 2', 'Jujutsu Kaisen 2nd Season', 23),
    media(3, 'JUJUTSU KAISEN 0', 'Jujutsu Kaisen 0', 1, 'MOVIE'),
  ];
  assert.equal(pickAnime(found, ['Jujutsu Kaisen'], 1, 3)?.id, 1);
  assert.equal(pickAnime(found, ['Jujutsu Kaisen'], 2, 3)?.id, 2);
  assert.equal(pickAnime(found, ['Jujutsu Kaisen'], 3, 1), null);
  assert.equal(pickAnime(found, ['Jujutsu Kaisen'], 1, 47), null, 'the entry has fewer episodes');
  assert.equal(pickAnime(found, ['Jujutsu Kaisen 0'], null, 1)?.id, 3);
});

test('reads AniSkip times', () => {
  assert.deepEqual(
    aniSkipSegments({
      results: [
        { skipType: 'op', interval: { startTime: 60, endTime: 150 } },
        { skipType: 'mixed-ed', interval: { startTime: 1300, endTime: 1390 } },
        { skipType: 'recap', interval: { startTime: 5, endTime: 5 } },
      ],
    }),
    [
      { type: 'intro', start: 60, end: 150 },
      { type: 'outro', start: 1300, end: 1390 },
    ],
  );
  assert.deepEqual(aniSkipSegments({ found: false }), []);
});

test('Anime-Skip parts end where the next begins, and only late credits may stay open', () => {
  const at = (time: number, name: string) => ({ at: time, type: { name } });
  const entry = (timestamps: ReturnType<typeof at>[]) => ({ number: '2', baseDuration: 1400, timestamps });
  assert.deepEqual(animeSkipSegments([entry([at(1300, 'Credits'), at(30, 'Intro'), at(120, 'Canon')])], 2), [
    { type: 'intro', start: 30, end: 120 },
    { type: 'outro', start: 1300, end: 1400 },
  ]);
  assert.deepEqual(animeSkipSegments([entry([at(30, 'Intro')])], 2), []);
  assert.deepEqual(animeSkipSegments([entry([at(30, 'Intro'), at(90, 'Canon')])], 3), []);
});
