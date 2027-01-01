import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { StreamSource } from '../../sources/types.ts';
import {
  buildDownloadQualityOptions,
  formatBytesLabel,
  formatQualityLabel,
} from '../quality-options.ts';

const source = (
  id: string,
  opts: Partial<StreamSource> = {},
): StreamSource => ({
  id,
  origin: 'nuvio',
  pluginId: opts.providerId ?? id,
  providerId: opts.providerId ?? id,
  provider: opts.provider ?? id,
  url: `https://example.test/${id}.mp4`,
  type: opts.type ?? 'file',
  quality: opts.quality,
  sizeBytes: opts.sizeBytes,
  headers: {},
  subtitles: [],
  drm: opts.drm ?? false,
  downloadable: opts.downloadable ?? true,
});

describe('download quality options', () => {
  it('formats quality and size labels', () => {
    assert.equal(formatQualityLabel(2160), '4K');
    assert.equal(formatQualityLabel(1080), '1080p');
    assert.equal(formatQualityLabel(undefined), 'Standard');
    assert.equal(formatBytesLabel(2 * 1024 ** 3), '2.0 GB');
    assert.equal(formatBytesLabel(512 * 1024 ** 2), '512 MB');
    assert.equal(formatBytesLabel(undefined), null);
  });

  it('filters non-downloadable/DRM/torrent sources and picks fastest stream per quality', () => {
    const sources = [
      source('drm-1080', { quality: 1080, drm: true }),
      source('torrent-4k', { quality: 2160, type: 'torrent', downloadable: false }),
      source('no-dl-720', { quality: 720, downloadable: false }),
      source('slow-1080', { quality: 1080, providerId: 'slow', type: 'hls' }),
      source('fast-1080', { quality: 1080, providerId: 'fast', type: 'file', sizeBytes: 1.5 * 1024 ** 3 }),
      source('sd-480', { quality: 480, providerId: 'mid', type: 'hls' }),
      source('std', { providerId: 'mid', type: 'file' }),
    ];
    const options = buildDownloadQualityOptions(sources, { slow: 1200, fast: 250, mid: 600 });
    assert.deepEqual(
      options.map((o) => [o.label, o.source.id, o.count, o.detail]),
      [
        ['1080p', 'fast-1080', 2, '1.5 GB · FILE'],
        ['480p', 'sd-480', 1, 'HLS'],
        ['Standard', 'std', 1, 'FILE'],
      ],
    );
  });
});
