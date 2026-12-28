import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { findLanguage, groupByLanguage, languageCode, languageName, numberRepeats } from '../languages.ts';

describe('player languages', () => {
  it('reads codes and names however plugins spell them', () => {
    assert.deepEqual(['en', 'eng', 'en-US', 'English [SDH]'].map(languageCode), ['en', 'en', 'en', 'en']);
    assert.equal(languageName('spa'), 'Spanish');
    assert.equal(languageName('Klingon'), 'Klingon');
    assert.equal(languageName('und'), 'Unknown');
  });

  it('groups subtitles by language in name order', () => {
    const groups = groupByLanguage([{ language: 'fre' }, { language: 'English' }, { language: 'en' }]);
    assert.deepEqual(
      groups.map((group) => [group.name, group.options.length]),
      [
        ['English', 2],
        ['French', 1],
      ],
    );
  });

  it('finds the remembered language', () => {
    const tracks = [{ language: 'fr' }, { language: 'eng' }];
    assert.equal(findLanguage(tracks, 'English'), tracks[1]);
    assert.equal(findLanguage(tracks, 'German'), null);
  });

  it('numbers only the names that repeat', () => {
    assert.deepEqual(numberRepeats(['English', 'French', 'English']), ['English 1', 'French', 'English 2']);
  });
});
