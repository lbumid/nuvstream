import assert from 'node:assert/strict';
import test from 'node:test';

import { parseClearKeys } from '../../sources/clear-keys.ts';
import { normalizeCloudstreamLinks } from '../../sources/normalize.ts';
import { DEFAULT_PREFERENCES, parsePreferences } from '../preferences.ts';
import { isNetworkError } from '../recovery.ts';
import { addonBaseUrl, addonSubtitlesPath, addonTracks, offersSubtitles } from '../subtitle-addons.ts';
import { findSubtitleDelay } from '../subtitle-sync.ts';
import { type Cue, isStyledSubtitle, withoutSdh } from '../subtitles.ts';

/** Irregular but repeatable times, one to eight seconds apart, as speech is. */
function speech(count: number, seed: number): number[] {
  let state = seed;
  let time = 0;
  return Array.from({ length: count }, () => {
    state = (state * 48271) % 2147483647;
    time += 1 + (state / 2147483647) * 7;
    return Math.round(time * 1000) / 1000;
  });
}
const starts = speech(200, 1);
const cues: Cue[] = starts.map((start) => ({ start, end: start + 2, text: 'x' }));

test('finds how late a subtitle file is', () => {
  const inVideo = starts.slice(20, 45).map((start) => start + 3.4);
  assert.equal(findSubtitleDelay(cues, [inVideo]), 3.4);
  assert.equal(findSubtitleDelay(cues, [starts.slice(20, 45).map((start) => start - 12.75)]), -12.75);
  assert.equal(findSubtitleDelay(cues, [starts.slice(20, 45)]), 0);
});

test('copes with lines missing from either side', () => {
  const inVideo = starts.slice(20, 60).filter((_, i) => i % 5 !== 0).map((start, i) => start + 2 + (i % 3) * 0.05);
  const delay = findSubtitleDelay(cues.filter((_, i) => i % 7 !== 0), [inVideo]);
  assert.ok(delay !== null && Math.abs(delay - 2.05) < 0.1, String(delay));
});

test('says nothing when unsure', () => {
  assert.equal(findSubtitleDelay(cues, []), null);
  assert.equal(findSubtitleDelay(cues, [starts.slice(0, 5)]), null, 'too few lines');
  for (let seed = 2; seed < 30; seed++) assert.equal(findSubtitleDelay(cues, [speech(30, seed)]), null, `unrelated times ${seed}`);
  const regular = Array.from({ length: 100 }, (_, i) => ({ start: i * 4, end: i * 4 + 1, text: 'x' }));
  assert.equal(findSubtitleDelay(regular, [regular.slice(10, 40).map((cue) => cue.start + 1)]), null, 'every fourth second fits');
});

test('hides text for hearing-impaired viewers', () => {
  assert.equal(withoutSdh('[door slams]\nWho is there?'), 'Who is there?');
  assert.equal(withoutSdh('JOHN: Hello (sighs) there'), 'Hello there');
  assert.equal(withoutSdh('- MARY: Yes.\n- [laughs]'), '- Yes.');
  assert.equal(withoutSdh('Born in (1984)'), 'Born in (1984)');
  assert.equal(withoutSdh('It is 10:30 now'), 'It is 10:30 now');
  assert.equal(withoutSdh('[MUSIC PLAYING]'), '');
});

test('tells styled subtitle files from plain ones', () => {
  assert.equal(isStyledSubtitle('[Script Info]\nTitle: x\n[Events]\nDialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,Hi'), true);
  assert.equal(isStyledSubtitle('1\n00:00:01,000 --> 00:00:02,000\nHi'), false);
});

test('reads add-on addresses, manifests and subtitles', () => {
  assert.equal(addonBaseUrl(' https://x.example/abc/manifest.json '), 'https://x.example/abc');
  assert.equal(addonBaseUrl('stremio://x.example/manifest.json'), 'https://x.example');
  assert.equal(addonBaseUrl('hello'), null);
  assert.equal(offersSubtitles({ resources: ['stream', { name: 'subtitles' }] }), true);
  assert.equal(offersSubtitles({ resources: ['stream'] }), false);
  assert.equal(addonSubtitlesPath('tt1', { season: 2, episode: 3 }), '/subtitles/series/tt1:2:3.json');
  assert.equal(addonSubtitlesPath('tt1', null), '/subtitles/movie/tt1.json');
  const list = { subtitles: [{ url: 'https://a/1.srt', lang: 'eng' }, { url: 'https://a/1.srt', lang: 'eng' }, { url: 5 }] };
  assert.deepEqual(addonTracks({ url: 'https://a', name: 'A' }, list), [{ url: 'https://a/1.srt', language: 'eng', addon: 'A' }]);
});

test('reads ClearKey keys in every form plugins use', () => {
  const kid = '00112233445566778899aabbccddeeff';
  const key = 'ffeeddccbbaa99887766554433221100';
  const expected = `${kid}:${key}`;
  assert.equal(parseClearKeys({ [kid]: key }), expected);
  assert.equal(parseClearKeys(`${kid.toUpperCase()}:${key}`), expected);
  const base64 = (hex: string) => Buffer.from(hex, 'hex').toString('base64url');
  assert.equal(parseClearKeys([{ kid: base64(kid), k: base64(key) }]), expected);
  assert.equal(parseClearKeys('nonsense'), undefined);
  assert.equal(parseClearKeys(undefined), undefined);

  const link = { name: 'n', source: 's', url: 'https://a/b.mpd', quality: 720, type: 'DASH', headers: {}, drm: true, kid: base64(kid), key: base64(key) };
  const [source] = normalizeCloudstreamLinks('p', { provider: 'p', hasDownloadSupport: true, links: [link], subtitles: [] });
  assert.equal(source?.clearKeys, expected);
  assert.equal(source?.downloadable, false);
});

test('new settings fall back to their defaults, and errors are told apart', () => {
  assert.deepEqual(parsePreferences('{"audioDelays":null,"gainDb":"5"}'), DEFAULT_PREFERENCES);
  assert.deepEqual(parsePreferences('{"audioDelays":{"2:":100}}').audioDelays, { '2:': 100 });
  assert.equal(isNetworkError(2004), true);
  assert.equal(isNetworkError(4003), false);
});
