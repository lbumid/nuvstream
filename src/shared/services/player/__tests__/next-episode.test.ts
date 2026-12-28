import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { StreamSource } from '../../sources/types.ts';
import { episodeAfter, rankSources } from '../next-episode.ts';

const episode = (season: number, number: number, current = false) => ({ season, episode: number, current });

describe('next episode', () => {
  it('follows season and episode order, whatever order the list came in', () => {
    assert.deepEqual(episodeAfter([episode(1, 3), episode(1, 2, true), episode(1, 1)]), episode(1, 3));
    assert.deepEqual(episodeAfter([episode(2, 1), episode(1, 9, true)]), episode(2, 1));
  });

  it('is nothing after the last one, or when the current one is not listed', () => {
    assert.equal(episodeAfter([episode(1, 1), episode(1, 2, true)]), null);
    assert.equal(episodeAfter([episode(1, 1)]), null);
  });

  it('keeps the provider in use ahead of higher quality', () => {
    const source = (provider: string, quality: number) => ({ provider, quality }) as StreamSource;
    const ranked = rankSources([source('b', 2160), source('a', 720), source('a', 1080)], 'a');
    assert.deepEqual(
      ranked.map((s) => [s.provider, s.quality]),
      [
        ['a', 1080],
        ['a', 720],
        ['b', 2160],
      ],
    );
  });
});
