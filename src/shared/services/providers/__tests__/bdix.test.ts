import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  bdixPriorityOf,
  moveBdixProvider,
  parseBdixPreferences,
  sortBdixByWorking,
  sortByBdixPriority,
  toggleBdixProvider,
} from '../bdix.ts';

describe('BDIX provider priority', () => {
  it('parses and deduplicates stored IDs safely', () => {
    assert.deepEqual(parseBdixPreferences(null), { ids: [] });
    assert.deepEqual(parseBdixPreferences('broken'), { ids: [] });
    assert.deepEqual(
      parseBdixPreferences(JSON.stringify({ ids: ['p1', ' p2 ', 'p1', '', 123] })),
      { ids: ['p1', 'p2'] },
    );
  });

  it('toggles and reorders providers', () => {
    let prefs = { ids: [] as string[] };
    prefs = toggleBdixProvider(prefs, 'a');
    prefs = toggleBdixProvider(prefs, 'b');
    prefs = toggleBdixProvider(prefs, 'c');
    assert.deepEqual(prefs.ids, ['a', 'b', 'c']);

    prefs = moveBdixProvider(prefs, 'c', 'up');
    assert.deepEqual(prefs.ids, ['a', 'c', 'b']);

    prefs = moveBdixProvider(prefs, 'a', 'up');
    assert.deepEqual(prefs.ids, ['a', 'c', 'b']);

    prefs = toggleBdixProvider(prefs, 'c');
    assert.deepEqual(prefs.ids, ['a', 'b']);
  });

  it('sorts BDIX providers first in priority order and preserves non-BDIX order', () => {
    const items = [
      { id: 'other1', pluginId: 'other1' },
      { id: 'bdix2#sub', pluginId: 'bdix2' },
      { id: 'other2', pluginId: 'other2' },
      { id: 'bdix1', pluginId: 'bdix1' },
    ];
    const sorted = sortByBdixPriority(items, ['bdix1', 'bdix2'], (i) => i);
    assert.deepEqual(
      sorted.map((i) => i.id),
      ['bdix1', 'bdix2#sub', 'other1', 'other2'],
    );
    assert.equal(bdixPriorityOf(['bdix1', 'bdix2'], items[1]!), 1);
    assert.equal(bdixPriorityOf(['bdix1', 'bdix2'], items[0]!), -1);
  });

  it('moves working BDIX providers ahead of untested and failed ones', () => {
    const result = sortBdixByWorking(
      { ids: ['fail1', 'untested1', 'ok1', 'ok2'] },
      (id) => (id.startsWith('ok') ? 'working' : id.startsWith('fail') ? 'failed' : 'untested'),
    );
    assert.deepEqual(result.ids, ['ok1', 'ok2', 'untested1', 'fail1']);
  });
});
