import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { StreamSource } from '../../sources/types.ts';
import {
  hasPreferredMatch,
  parsePreferredQuality,
  pickBestStream,
  rankSourcesForPlay,
} from '../stream-selector.ts';

const source = (
  id: string,
  quality?: number,
  type: StreamSource['type'] = 'hls',
  providerId = id,
): StreamSource => ({
  id,
  origin: 'nuvio',
  pluginId: providerId,
  providerId,
  provider: providerId,
  url: `https://example.test/${id}.m3u8`,
  type,
  quality,
  headers: {},
  subtitles: [],
  drm: false,
  downloadable: type !== 'torrent',
});

describe('stream selector', () => {
  it('parses preferred quality setting', () => {
    assert.equal(parsePreferredQuality('auto'), null);
    assert.equal(parsePreferredQuality(''), null);
    assert.equal(parsePreferredQuality('1080'), 1080);
    assert.equal(parsePreferredQuality('2160'), 2160);
    assert.equal(parsePreferredQuality('invalid'), null);
  });

  it('picks highest quality and fastest provider in auto mode, keeping torrents last', () => {
    const list = [
      source('slow-4k', 2160, 'hls', 'slow'),
      source('fast-4k', 2160, 'file', 'fast'),
      source('fast-1080', 1080, 'file', 'fast'),
      source('torrent-4k', 2160, 'torrent', 'p2p'),
    ];
    const latencies = { slow: 1800, fast: 300, p2p: 50 };
    const ranked = rankSourcesForPlay(list, 'auto', latencies);
    assert.deepEqual(
      ranked.map((s) => s.id),
      ['fast-4k', 'slow-4k', 'fast-1080', 'torrent-4k'],
    );
    assert.equal(pickBestStream(list, 'auto', latencies)?.id, 'fast-4k');
  });

  it('prefers exact match, then lower, then unknown, then smallest overshoot for preferred quality', () => {
    const list = [
      source('uhd', 2160),
      source('qhd', 1440),
      source('hd', 720),
      source('sd', 480),
      source('unk', undefined),
      source('fhd', 1080),
    ];
    const ranked = rankSourcesForPlay(list, '1080');
    assert.deepEqual(
      ranked.map((s) => s.id),
      ['fhd', 'hd', 'sd', 'unk', 'qhd', 'uhd'],
    );
    assert.equal(hasPreferredMatch(list, '1080'), true);
    assert.equal(hasPreferredMatch(list, '480'), true);
    assert.equal(hasPreferredMatch(list, 'auto'), false);
    assert.equal(hasPreferredMatch([source('only-720', 720)], '1080'), false);
  });
});
