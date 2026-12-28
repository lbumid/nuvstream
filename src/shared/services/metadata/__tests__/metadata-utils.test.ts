import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { CatalogPersonCredit } from '../catalog.types.ts';
import { ageOn, dedupeMedia, filmography, personShelves, sortItems } from '../metadata.utils.ts';

const credit = (id: number, extra: Partial<CatalogPersonCredit> = {}): CatalogPersonCredit => ({
  id,
  media_type: 'movie',
  poster_path: '/p.jpg',
  backdrop_path: null,
  ...extra,
});

describe('metadata utils', () => {
  it('keeps one of each title, telling movies and series apart', () => {
    assert.equal(dedupeMedia([credit(1), credit(1), credit(1, { media_type: 'tv' })]).length, 2);
  });

  it('sorts by rating in both directions and leaves the default order alone', () => {
    const items = [credit(1, { vote_average: 5 }), credit(2, { vote_average: 9 })];
    assert.deepEqual(sortItems(items, 'rating', 'desc').map((i) => i.id), [2, 1]);
    assert.deepEqual(sortItems(items, 'rating', 'asc').map((i) => i.id), [1, 2]);
    assert.equal(sortItems(items, 'default', 'desc'), items);
  });

  it('filters a filmography by department, listing a title once', () => {
    const credits = [
      credit(1, { department: 'Acting' }),
      credit(1, { department: 'Directing' }),
      credit(2, { department: 'Writing', poster_path: null }),
    ];
    assert.equal(filmography(credits, 'all', 'popularity').length, 1);
    assert.equal(filmography(credits, 'Directing', 'popularity').length, 1);
    assert.equal(filmography(credits, 'Writing', 'popularity').length, 0);
  });

  it('splits work into popular, released newest first, and upcoming soonest first', () => {
    const shelves = personShelves(
      [
        credit(1, { release_date: '2020-01-01', popularity: 1 }),
        credit(2, { release_date: '2027-05-01', popularity: 3 }),
        credit(3, { release_date: '2025-01-01', popularity: 2 }),
        credit(4, { release_date: '2027-01-01' }),
      ],
      '2026-12-28',
    );
    assert.deepEqual(shelves.popular.map((c) => c.id), [2, 3, 1, 4]);
    assert.deepEqual(shelves.latest.map((c) => c.id), [3, 1]);
    assert.deepEqual(shelves.upcoming.map((c) => c.id), [4, 2]);
  });

  it('leaves talk-show visits out of Popular, but not a show someone hosts', () => {
    const talk = { genre_ids: [10767], department: 'Acting', media_type: 'tv' as const };
    const { popular } = personShelves(
      [credit(1, { ...talk, character: 'Self - Guest' }), credit(2, { ...talk, character: 'Self - Host' }), credit(3)],
      '2026-12-28',
    );
    assert.deepEqual(popular.map((c) => c.id).sort(), [2, 3]);
  });

  it('counts age by the birthday, not the calendar year', () => {
    assert.equal(ageOn('1990-06-15', '2026-06-14'), 35);
    assert.equal(ageOn('1990-06-15', '2026-06-15'), 36);
  });
});
