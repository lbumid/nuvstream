import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { planDashExport, planHlsExport } from '../export-plan.ts';
import type { StreamSource } from '../../sources/types.ts';
import { findDownload, groupDownloads } from '../library.ts';
import { findDownloadSource, pickDownloadSource } from '../season-download.ts';
import type { DownloadRecord } from '../types.ts';

const record = (id: string, changes: Partial<DownloadRecord>): DownloadRecord =>
  ({ id, title: id, status: 'completed', bytesDownloaded: 10, createdAt: 1, meta: null, mediaRef: null, ...changes }) as DownloadRecord;

const episode = (season: number, ep: number, status: DownloadRecord['status'] = 'completed') =>
  record(`s${season}e${ep}-${status}`, {
    status,
    createdAt: season * 100 + ep,
    meta: { key: 'tmdb:tv:1', kind: 'series', showTitle: 'Show', posterUrl: null, season, episode: ep, resumeKey: 'k' },
    mediaRef: { kind: 'tmdb', type: 'tv', id: 1, season, episode: ep },
  });

const reader = (files: Record<string, string>) => async (name: string) => {
  const text = files[name];
  if (text === undefined) throw new Error(`missing ${name}`);
  return text;
};

describe('download library', () => {
  it('files episodes under their series in order', () => {
    const groups = groupDownloads([episode(2, 1), episode(1, 2, 'paused'), episode(1, 1), record('old', {})]);
    const series = groups.find((g) => g.key === 'tmdb:tv:1')!;
    assert.deepEqual(series.items.map((i) => i.meta!.season! * 10 + i.meta!.episode!), [11, 12, 21]);
    assert.equal(series.completed, 2);
    assert.equal(series.unfinished, 1);
    assert.equal(series.bytes, 30);
    assert.equal(groups.length, 2);
  });

  it('finds the download of one episode, preferring a finished one', () => {
    const list = [episode(1, 1, 'failed'), episode(1, 1), episode(1, 2, 'canceled')];
    assert.equal(findDownload(list, { kind: 'tmdb', type: 'tv', id: 1, season: 1, episode: 1 })!.status, 'completed');
    assert.equal(findDownload(list, { kind: 'tmdb', type: 'tv', id: 1, season: 1, episode: 2 }), null);
    assert.equal(findDownload(list, { kind: 'tmdb', type: 'movie', id: 1 }), null);
  });

  it('joins an fMP4 stream behind its init segment', async () => {
    const plan = await planHlsExport(
      reader({
        'index.m3u8': '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nv.m3u8\n',
        'v.m3u8': '#EXTM3U\n#EXT-X-MAP:URI="v_init0.mp4"\n#EXTINF:4,\nv_0.m4s\n#EXTINF:4,\nv_1.m4s\n',
      }),
    );
    assert.deepEqual(plan, {
      tracks: [[{ path: 'v_init0.mp4' }, { path: 'v_0.m4s' }, { path: 'v_1.m4s' }]],
      extension: 'mp4',
    });
  });

  it('gives each encrypted segment its key and IV', async () => {
    const plan = await planHlsExport(
      reader({
        'index.m3u8':
          '#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:10\n#EXT-X-KEY:METHOD=AES-128,URI="k.key"\nv_0.ts\nv_1.ts\n' +
          '#EXT-X-KEY:METHOD=AES-128,URI="k2.key",IV=0xAB\nv_2.ts\n#EXT-X-KEY:METHOD=NONE\nv_3.ts\n',
      }),
    );
    const zeros = (end: string) => end.padStart(32, '0');
    assert.deepEqual(plan.tracks[0], [
      { path: 'v_0.ts', key: 'k.key', iv: zeros('a') },
      { path: 'v_1.ts', key: 'k.key', iv: zeros('b') },
      { path: 'v_2.ts', key: 'k2.key', iv: zeros('AB') },
      { path: 'v_3.ts' },
    ]);
  });

  it('cuts byte ranges instead of repeating a shared file', async () => {
    const plan = await planHlsExport(
      reader({
        'index.m3u8':
          '#EXTM3U\n#EXT-X-MAP:URI="all.mp4",BYTERANGE="100@0"\n#EXT-X-BYTERANGE:50@100\nall.mp4\n' +
          '#EXT-X-BYTERANGE:60\nall.mp4\n',
      }),
    );
    assert.deepEqual(plan.tracks[0], [
      { path: 'all.mp4', offset: 0, length: 100 },
      { path: 'all.mp4', offset: 100, length: 50 },
      { path: 'all.mp4', offset: 150, length: 60 },
    ]);
  });

  it('keeps separate HLS audio as a second track, taking the default one', async () => {
    const plan = await planHlsExport(
      reader({
        'index.m3u8':
          '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",URI="t0.m3u8"\n' +
          '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",DEFAULT=YES,URI="t1.m3u8"\n' +
          '#EXT-X-STREAM-INF:BANDWIDTH=1,AUDIO="a"\nv.m3u8\n',
        'v.m3u8': '#EXTM3U\nv_0.ts\n',
        't1.m3u8': '#EXTM3U\nt1_0.aac\n',
      }),
    );
    assert.deepEqual(plan, { tracks: [[{ path: 'v_0.ts' }], [{ path: 't1_0.aac' }]], extension: 'mp4' });
  });

  it('lists DASH video and audio files in playing order', () => {
    const mpd = `<MPD><Period>
      <AdaptationSet contentType="audio"><Representation><BaseURL>r1.mp4</BaseURL></Representation></AdaptationSet>
      <AdaptationSet contentType="video"><Representation>
        <SegmentTemplate initialization="r0_init.mp4" media="r0_$Number$.m4s"/>
      </Representation></AdaptationSet>
    </Period></MPD>`;
    const plan = planDashExport(mpd, ['r0_10.m4s', 'index.mpd', 'r0_2.m4s', 'r0_init.mp4', 'r1.mp4']);
    assert.deepEqual(
      plan.tracks.map((t) => t.map((p) => p.path)),
      [['r0_init.mp4', 'r0_2.m4s', 'r0_10.m4s'], ['r1.mp4']],
    );
    assert.throws(() => planDashExport('<MPD><Period/><Period/></MPD>', []), /several parts/);
  });
});

const source = (id: string, changes: Partial<StreamSource>): StreamSource =>
  ({ id, provider: 'A', type: 'hls', downloadable: true, drm: false, ...changes }) as StreamSource;

describe('season download', () => {
  const list = [
    source('uhd', { quality: 2160 }),
    source('hd', { quality: 720 }),
    source('full', { quality: 1080 }),
    source('torrent', { quality: 1080, type: 'torrent', provider: 'B' }),
    source('other', { quality: 480, provider: 'B' }),
  ];

  it('prefers the same provider, then 1080p or the next best below', () => {
    assert.equal(pickDownloadSource(list)!.id, 'full');
    assert.equal(pickDownloadSource(list, 'B')!.id, 'other');
    assert.equal(pickDownloadSource([list[0]!])!.id, 'uhd');
    assert.equal(pickDownloadSource([list[3]!]), null);
  });

  it('stops resolving shortly after the first usable source', async () => {
    const found = await findDownloadSource(
      (onSource, signal) =>
        new Promise<void>((done) => {
          signal.addEventListener('abort', () => done());
          onSource(list[1]!);
        }),
      { signal: new AbortController().signal, settleMs: 5 },
    );
    assert.equal(found!.id, 'hd');
  });
});
