import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dashDataUri } from '../dash.ts';
import type { RawFormat } from '../innertube.service.ts';

const track = (itag: number, mimeType: string, extra: Partial<RawFormat> = {}): RawFormat => ({
  itag,
  mimeType,
  url: `https://example.com/v?itag=${itag}&x=1`,
  initRange: { start: '0', end: '700' },
  indexRange: { start: '701', end: '900' },
  approxDurationMs: '150000',
  ...extra,
});

const picture = (itag: number, height: number) =>
  track(itag, 'video/mp4; codecs="avc1.4D401E"', { height, width: height * 2 });
const sound = (itag: number, extra: Partial<RawFormat> = {}) => track(itag, 'audio/mp4; codecs="mp4a.40.2"', extra);

test('joins the best picture up to 1080p with the original sound track', () => {
  const result = dashDataUri([
    picture(137, 1080),
    picture(266, 2160),
    picture(136, 720),
    sound(1, { bitrate: 200, audioTrack: { audioIsDefault: false } }),
    sound(140, { bitrate: 100 }),
  ]);
  const manifest = decodeURIComponent(result!.uri.split(',')[1]!);
  assert.equal(result!.height, 1080);
  assert.match(manifest, /id="137"/);
  assert.match(manifest, /id="140"/);
  assert.match(manifest, /itag=137&amp;x=1/);
  assert.match(manifest, /PT150S/);
});

test('needs both a picture and a sound track', () => {
  assert.equal(dashDataUri([picture(137, 1080)]), null);
  assert.equal(dashDataUri(undefined), null);
});
