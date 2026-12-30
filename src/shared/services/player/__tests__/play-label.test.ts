import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { resolvePlayLabel } from '../play-label.ts';

describe('resolvePlayLabel', () => {
  it('formats movie labels for idle, in-progress, completed, and unavailable states', () => {
    assert.equal(resolvePlayLabel({ kind: 'movie' }), 'Play');
    assert.equal(resolvePlayLabel({ kind: 'movie', progress: { position: 0, duration: 7200 } }), 'Play');
    assert.equal(resolvePlayLabel({ kind: 'movie', progress: { position: 1800, duration: 7200 } }), 'Resume');
    assert.equal(resolvePlayLabel({ kind: 'movie', progress: { position: 6600, duration: 7200 } }), 'Watch again');
    assert.equal(resolvePlayLabel({ kind: 'movie', available: false }), 'Unavailable');
  });

  it('formats series labels with season and episode tags', () => {
    assert.equal(resolvePlayLabel({ kind: 'series', season: 1, episode: 1 }), 'Play S1 E1');
    assert.equal(
      resolvePlayLabel({ kind: 'series', season: 2, episode: 5, progress: { position: 600, duration: 2400 } }),
      'Resume S2 E5',
    );
    assert.equal(
      resolvePlayLabel({ kind: 'series', season: 1, episode: 3, progress: { position: 2300, duration: 2400 } }),
      'Watch again S1 E3',
    );
    assert.equal(resolvePlayLabel({ kind: 'series', season: null, episode: 4 }), 'Play E4');
    assert.equal(resolvePlayLabel({ kind: 'series', available: false }), 'Unavailable');
  });
});
