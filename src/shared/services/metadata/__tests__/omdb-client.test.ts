import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { fetchOmdbRatings, parseOmdbApiKeys } from '../omdb-client.ts';

describe('omdb-client', () => {
  it('parses comma/whitespace-separated keys and removes duplicates', () => {
    assert.deepEqual(parseOmdbApiKeys('key1, key2, key1  '), ['key1', 'key2']);
    assert.deepEqual(parseOmdbApiKeys(''), []);
    assert.deepEqual(parseOmdbApiKeys(null), []);
  });

  it('falls back to the second key when the first hits quota limit', async () => {
    const called: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      called.push(url);
      if (url.includes('apikey=key1')) {
        return new Response(JSON.stringify({ Response: 'False', Error: 'Request limit reached!' }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          Response: 'True',
          Rated: 'PG-13',
          imdbRating: '8.8',
          Metascore: '74',
          Ratings: [{ Source: 'Rotten Tomatoes', Value: '87%' }],
        }),
        { status: 200 },
      );
    };

    const result = await fetchOmdbRatings('tt1375666', ['key1', 'key2'], mockFetch);
    assert.equal(called.length, 2);
    assert.deepEqual(result, {
      rated: 'PG-13',
      rottenTomatoes: '87%',
      metascore: '74',
      imdbRating: '8.8',
      director: undefined,
      writer: undefined,
    });
  });

  it('stops immediately on movie-not-found without burning backup key quota', async () => {
    let calls = 0;
    const mockFetch: typeof fetch = async () => {
      calls += 1;
      return new Response(JSON.stringify({ Response: 'False', Error: 'Movie not found!' }), { status: 200 });
    };

    const result = await fetchOmdbRatings('tt0000000', ['key1', 'key2'], mockFetch);
    assert.equal(calls, 1);
    assert.equal(result, null);
  });

  it('maps N/A fields to undefined and falls back on HTTP 429', async () => {
    const mockFetch: typeof fetch = async (input) => {
      if (String(input).includes('apikey=bad')) {
        return new Response('rate limited', { status: 429 });
      }
      return new Response(
        JSON.stringify({
          Response: 'True',
          Rated: 'N/A',
          imdbRating: '7.5',
          Metascore: 'N/A',
          Director: 'N/A',
          Writer: 'Someone',
        }),
        { status: 200 },
      );
    };

    const result = await fetchOmdbRatings('tt1234567', ['bad', 'good'], mockFetch);
    assert.deepEqual(result, {
      rated: undefined,
      rottenTomatoes: undefined,
      metascore: undefined,
      imdbRating: '7.5',
      director: undefined,
      writer: 'Someone',
    });
  });
});
