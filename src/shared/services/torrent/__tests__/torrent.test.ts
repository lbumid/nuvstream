import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { normalizeCloudstreamLinks, normalizeNuvioStreams } from '../../sources/normalize.ts';
import { buildMagnet, parseTorrent } from '../magnet.ts';
import { torrentStatus } from '../status.ts';

const HASH = '08ada5a7a6183aae1e09d831df6748d566095a10';

describe('torrent streams', () => {
  it('reads infoHash, fileIdx, filename and trackers', () => {
    const info = parseTorrent({
      infoHash: HASH.toUpperCase(),
      fileIdx: 3,
      behaviorHints: { filename: 'a.mkv' },
      sources: ['tracker:udp://t.example:1/announce', 'tracker:file:///etc/hosts', 'dht:abc'],
    });
    assert.deepEqual(info, { infoHash: HASH, fileIndex: 3, fileName: 'a.mkv', trackers: ['udp://t.example:1/announce'] });
  });

  it('reads magnet links, base32 hashes and torrent:// addresses', () => {
    const magnet = parseTorrent({
      url: 'magnet:?xt=urn:btih:BCW2LJ5GDA5K4HQJ3AY56Z2I2VTASWQQ&dn=Sintel&tr=udp%3A%2F%2Ft.example%3A1',
    })!;
    assert.equal(magnet.infoHash, HASH);
    assert.equal(magnet.fileName, 'Sintel');
    assert.deepEqual(magnet.trackers, ['udp://t.example:1']);
    assert.equal(parseTorrent({ url: `torrent://${HASH}/2` })!.fileIndex, 2);
  });

  it('ignores ordinary links and bad hashes', () => {
    assert.equal(parseTorrent({ url: 'https://example.com/v.mp4' }), null);
    assert.equal(parseTorrent({ infoHash: 'nope' }), null);
  });

  it('adds the default trackers to the magnet', () => {
    const magnet = buildMagnet({ infoHash: HASH, trackers: [] });
    assert.ok(magnet.startsWith(`magnet:?xt=urn:btih:${HASH}&tr=`));
    assert.equal(magnet.split('&tr=').length - 1, 20);
  });

  it('keeps torrent results from both plugin kinds, without offering a download', () => {
    const [nuvio] = normalizeNuvioStreams('p', 'P', JSON.stringify([{ infoHash: HASH, title: 'Film 1080p' }]));
    assert.equal(nuvio!.type, 'torrent');
    assert.equal(nuvio!.quality, 1080);
    assert.equal(nuvio!.downloadable, false);
    assert.equal(nuvio!.torrent!.infoHash, HASH);
    const [cloud] = normalizeCloudstreamLinks('c', {
      provider: 'C',
      hasDownloadSupport: true,
      subtitles: [],
      links: [{ name: 'n', source: 's', url: `magnet:?xt=urn:btih:${HASH}`, quality: 720, type: 'MAGNET', headers: {} }],
    });
    assert.equal(cloud!.type, 'torrent');
    assert.equal(cloud!.downloadable, false);
  });

  it('words the status like Nuvio does', () => {
    const stats = { phase: 'streaming', error: null, peers: 8, seeds: 5, downloadSpeed: 2 * 1024 * 1024, uploadSpeed: 0, downloadedBytes: 3 * 1024 * 1024, bufferProgress: 0 } as const;
    assert.equal(torrentStatus(stats, { hideStats: false }), '3.0 MB downloaded · 5 seeds · 8 peers · 2.0 MB/s');
    assert.equal(torrentStatus(stats, { hideStats: false, bufferedSeconds: 4.2 }), '4s buffered · 5 seeds · 8 peers · 2.0 MB/s');
    assert.equal(torrentStatus({ ...stats, phase: 'fetching_metadata' }, { hideStats: true }), 'Fetching torrent metadata…');
  });
});
