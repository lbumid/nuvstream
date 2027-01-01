import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isAnimeOnly } from '../providers.ts';

describe('isAnimeOnly', () => {
  it('treats a provider that lists only anime kinds as anime-only', () => {
    assert.equal(isAnimeOnly({ types: ['Anime'] }), true);
    assert.equal(isAnimeOnly({ types: ['Anime', 'AnimeMovie', 'OVA'] }), true);
    assert.equal(isAnimeOnly({ types: ['ova'] }), true);
  });

  it('keeps a provider that also lists movies or series', () => {
    assert.equal(isAnimeOnly({ types: ['Movie', 'TvSeries', 'Anime'] }), false);
    assert.equal(isAnimeOnly({ types: ['Anime', 'Cartoon'] }), false);
  });

  it('keeps a provider that names no types', () => {
    assert.equal(isAnimeOnly({ types: [] }), false);
  });
});
