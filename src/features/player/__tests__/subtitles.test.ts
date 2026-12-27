import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { decodeSubtitleBytes, parseSubtitles, subtitleTextAt } from '../subtitles.ts';

describe('external subtitles (PL-2)', () => {
  it('reads SRT and WebVTT, dropping tags', () => {
    const srt = '1\r\n00:00:01,000 --> 00:00:03,500\r\n<i>Hello</i> &amp; bye\r\nsecond line\r\n\r\n2\r\n00:00:04,000 --> 00:00:05,000\r\n{\\an8}Top\r\n';
    assert.deepEqual(parseSubtitles(srt), [
      { start: 1, end: 3.5, text: 'Hello & bye\nsecond line' },
      { start: 4, end: 5, text: 'Top' },
    ]);
    const vtt = 'WEBVTT\n\nintro\n01:02.500 --> 01:04.000 align:start\n<v Sam>Hi\n';
    assert.deepEqual(parseSubtitles(vtt), [{ start: 62.5, end: 64, text: 'Hi' }]);
  });

  it('reads ASS dialogue that contains commas', () => {
    const ass = '[Script Info]\nTitle: x\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:02.00,0:00:04.00,Default,,0,0,0,,{\\i1}One, two\\Nthree\n';
    assert.deepEqual(parseSubtitles(ass), [{ start: 2, end: 4, text: 'One, two\nthree' }]);
  });

  it('shows overlapping cues together and nothing between cues', () => {
    const cues = [
      { start: 1, end: 10, text: 'long' },
      { start: 2, end: 3, text: 'short' },
    ];
    assert.equal(subtitleTextAt(cues, 0.5), '');
    assert.equal(subtitleTextAt(cues, 2.5), 'long\nshort');
    assert.equal(subtitleTextAt(cues, 5), 'long');
    assert.equal(subtitleTextAt(cues, 10), '');
  });

  it('decodes UTF-8, UTF-16 and Latin-1 files', () => {
    assert.equal(decodeSubtitleBytes(new TextEncoder().encode('\uFEFFcafé')), 'café');
    assert.equal(decodeSubtitleBytes(new Uint8Array([0xff, 0xfe, 0x68, 0, 0x69, 0])), 'hi');
    assert.equal(decodeSubtitleBytes(new Uint8Array([0x63, 0xe9])), 'cé');
  });
});
