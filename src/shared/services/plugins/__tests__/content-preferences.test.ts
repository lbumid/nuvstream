import assert from 'node:assert/strict';
import test from 'node:test';

import { adultAllowed, DEFAULT_CONTENT_PREFERENCES, languageAllowed } from '../content-preferences.ts';

const only = (...languages: string[]) => ({ ...DEFAULT_CONTENT_PREFERENCES, languages });

test('adult extensions are left out until allowed', () => {
  assert.equal(adultAllowed(['Movie', 'NSFW'], DEFAULT_CONTENT_PREFERENCES), false);
  assert.equal(adultAllowed(['Movie'], DEFAULT_CONTENT_PREFERENCES), true);
  assert.equal(adultAllowed(['nsfw'], { ...DEFAULT_CONTENT_PREFERENCES, nsfw: true }), true);
});

test('languages filter extensions, keeping the ones that cannot be told apart', () => {
  assert.equal(languageAllowed('hi', DEFAULT_CONTENT_PREFERENCES), true);
  assert.equal(languageAllowed('hi', only('en')), false);
  assert.equal(languageAllowed('en, hi', only('hi')), true);
  assert.equal(languageAllowed(null, only('en')), true);
  assert.equal(languageAllowed('multi', only('en')), true);
});
