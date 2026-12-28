import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { openTestDrizzleDb } from '../../plugins/__tests__/helpers.ts';
import { LATEST_SCHEMA_VERSION, getUserVersion, migrateDatabase } from '../../plugins/database.ts';
import type { StreamSource } from '../../sources/types.ts';
import { DownloadManager } from '../download-manager.ts';
import { DownloadStore } from '../download-store.ts';
import { pickRefreshedSource } from '../refresh-source.ts';
import { planDash } from '../segmented/dash.ts';
import { planHls } from '../segmented/hls.ts';
import { type SegmentedIo, createSegmentedTask } from '../segmented/segmented-task.ts';
import { DownloadValidationError, type DownloadExecutor, type DownloadRecord } from '../types.ts';

const serve = (pages: Record<string, string>) => async (url: string) => {
  const text = pages[url];
  if (text === undefined) throw new Error(`HTTP 404 for ${url}`);
  return { text, url };
};

const hasCode = (code: string) => (err: unknown) => err instanceof DownloadValidationError && err.code === code;

const HOST = 'https://cdn.example/s/';
const MASTER = [
  '#EXTM3U',
  '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="English",URI="audio.m3u8"',
  '#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360,AUDIO="a"',
  'low.m3u8',
  '#EXT-X-STREAM-INF:BANDWIDTH=4000000,RESOLUTION=1920x1080,AUDIO="a"',
  'high.m3u8',
].join('\n');
const media = (name: string) =>
  [
    '#EXTM3U',
    '#EXT-X-TARGETDURATION:4',
    '#EXT-X-KEY:METHOD=AES-128,URI="key.bin?token=1"',
    '#EXTINF:4.0,',
    `${name}0.ts?token=1`,
    '#EXTINF:4.0,',
    `${name}1.ts?token=1`,
    '#EXT-X-ENDLIST',
  ].join('\n');
const HLS = {
  [`${HOST}master.m3u8`]: MASTER,
  [`${HOST}high.m3u8`]: media('h'),
  [`${HOST}low.m3u8`]: media('l'),
  [`${HOST}audio.m3u8`]: media('a'),
};

describe('HLS planning (DL-2, T4.2)', () => {
  it('keeps the chosen quality and its audio, using only local names', async () => {
    const plan = await planHls(`${HOST}master.m3u8`, serve(HLS), 1080);
    assert.deepEqual(plan.texts.map((t) => t.path), ['v.m3u8', 't0.m3u8', 'index.m3u8']);
    for (const t of plan.texts) assert.doesNotMatch(t.text, /https:|token/);
    assert.match(plan.texts[2]!.text, /URI="t0\.m3u8"/);
    assert.ok(plan.files.some((f) => f.url === `${HOST}h1.ts?token=1`));
    assert.ok(!plan.files.some((f) => f.url.includes('/l0.ts')));
    // The video and audio playlists share one key, which is downloaded once.
    assert.equal(plan.files.filter((f) => f.url.includes('key.bin')).length, 1);
    assert.equal(plan.estimatedBytes, 4_000_000);

    const low = await planHls(`${HOST}master.m3u8`, serve(HLS), 480);
    assert.ok(low.files.some((f) => f.url.includes('/l0.ts')));
  });

  it('refuses live, DRM and non-playlist responses', async () => {
    const one = (text: string) => planHls(`${HOST}x.m3u8`, serve({ [`${HOST}x.m3u8`]: text }));
    await assert.rejects(one('#EXTM3U\n#EXTINF:4,\na.ts'), hasCode('LIVE_UNSUPPORTED'));
    await assert.rejects(
      one('#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://k"\n#EXTINF:4,\na.ts\n#EXT-X-ENDLIST'),
      hasCode('DRM_UNSUPPORTED'),
    );
    await assert.rejects(one('<html>blocked</html>'), hasCode('STREAM_UNSUPPORTED'));
  });
});

const MPD = `<?xml version="1.0"?>
<MPD type="static" mediaPresentationDuration="PT8S"><Period>
 <AdaptationSet mimeType="video/mp4">
  <SegmentTemplate initialization="$RepresentationID$/init.mp4" media="$RepresentationID$/$Number%03d$.m4s?t=1&amp;u=2" duration="4" startNumber="1"/>
  <Representation id="v360" height="360" bandwidth="800000"/>
  <Representation id="v1080" height="1080" bandwidth="4000000"/>
 </AdaptationSet>
 <AdaptationSet mimeType="audio/mp4">
  <Representation id="a1" bandwidth="128000"><BaseURL>audio.mp4</BaseURL><SegmentBase indexRange="100-200"><Initialization range="0-99"/></SegmentBase></Representation>
 </AdaptationSet>
</Period></MPD>`;

describe('DASH planning (DL-2, T4.2)', () => {
  it('keeps one video and the audio, and rewrites the manifest to local files', async () => {
    const plan = await planDash(`${HOST}m.mpd`, serve({ [`${HOST}m.mpd`]: MPD }), 1080);
    assert.deepEqual(plan.files.map((f) => f.path), ['r0_init.mp4', 'r0_1.m4s', 'r0_2.m4s', 'r1.mp4']);
    assert.equal(plan.files[1]!.url, `${HOST}v1080/001.m4s?t=1&u=2`);
    assert.equal(plan.files[3]!.url, `${HOST}audio.mp4`);
    const text = plan.texts[0]!.text;
    assert.doesNotMatch(text, /https:|v360|\?t=/);
    assert.match(text, /media="r0_\$Number\$\.m4s"/);
    assert.match(text, /<BaseURL>r1\.mp4<\/BaseURL>/);
    assert.match(text, /indexRange="100-200"/);
  });

  it('follows a segment timeline with repeats', async () => {
    const mpd = `<MPD type="static" mediaPresentationDuration="PT6S"><Period><AdaptationSet contentType="video">
      <Representation id="v" height="720"><SegmentTemplate media="s_$Time$.m4s" timescale="1000">
      <SegmentTimeline><S t="0" d="2000" r="-1"/></SegmentTimeline></SegmentTemplate></Representation>
      </AdaptationSet></Period></MPD>`;
    const plan = await planDash(`${HOST}t.mpd`, serve({ [`${HOST}t.mpd`]: mpd }));
    assert.deepEqual(plan.files.map((f) => f.path), ['r0_0.m4s', 'r0_2000.m4s', 'r0_4000.m4s']);
  });

  it('refuses live and protected manifests', async () => {
    const one = (text: string) => planDash(`${HOST}x.mpd`, serve({ [`${HOST}x.mpd`]: text }));
    await assert.rejects(one('<MPD type="dynamic"></MPD>'), hasCode('LIVE_UNSUPPORTED'));
    await assert.rejects(
      one(MPD.replace('<AdaptationSet mimeType="video/mp4">', '<AdaptationSet mimeType="video/mp4"><ContentProtection/>')),
      hasCode('DRM_UNSUPPORTED'),
    );
  });
});

function memoryIo(pages: Record<string, string>, failing = new Set<string>()) {
  const disk = new Map<string, string>();
  const fetched: string[] = [];
  const io: SegmentedIo = {
    fetchText: (url) => serve(pages)(url),
    async downloadFile(url, file) {
      if (failing.has(url)) throw new Error('response has status: 403');
      fetched.push(url);
      disk.set(file, url);
      return 10;
    },
    fileSize: (file) => (disk.has(file) ? 10 : null),
    readText: async (file) => disk.get(file) ?? null,
    writeText: async (file, text) => void disk.set(file, text),
    resetFolder: async (folder) => {
      for (const key of disk.keys()) if (key.startsWith(`${folder}/`)) disk.delete(key);
    },
    getFreeDiskBytes: async () => null,
  };
  return { io, disk, fetched };
}

const record = (overrides: Partial<DownloadRecord> = {}): DownloadRecord => ({
  id: 'd1', title: 'T', origin: 'nuvio', pluginId: 'p', provider: 'P', url: `${HOST}master.m3u8`,
  streamType: 'hls', headers: {}, drm: false, downloadable: true, status: 'downloading',
  localPath: null, tempPath: 'file:///dl/d1.hls', bytesDownloaded: 0, totalBytes: null,
  refreshAttempted: false, error: null, quality: 1080, sourceTitle: null, mediaRef: null,
  subtitles: [], meta: null, createdAt: 1, updatedAt: 1, ...overrides,
});

describe('segmented download task (DL-1, DL-4)', () => {
  it('counts every file when several finish at the same time', async () => {
    const { io, fetched } = memoryIo(HLS);
    const result = await createSegmentedTask(record(), io, () => {}).start();
    assert.ok(fetched.length > 1);
    assert.equal(result.bytesDownloaded, fetched.length * 10);
  });

  it('downloads only the missing files when started again', async () => {
    const failing = new Set([`${HOST}a1.ts?token=1`]);
    const { io, fetched } = memoryIo(HLS, failing);
    await assert.rejects(createSegmentedTask(record(), io, () => {}).start(), /403/);
    const first = fetched.length;
    assert.ok(first > 0);

    failing.clear();
    const result = await createSegmentedTask(record(), io, () => {}).start();
    assert.equal(new Set(fetched).size, fetched.length, 'no file was downloaded twice');
    assert.ok(fetched.length > first);
    assert.equal(result.bytesDownloaded, fetched.length * 10);
  });
});

const source = (overrides: Partial<StreamSource> = {}): StreamSource => ({
  id: 's', origin: 'nuvio', pluginId: 'p', provider: 'P', url: `${HOST}a.mp4`, type: 'file',
  headers: {}, subtitles: [], drm: false, downloadable: true, ...overrides,
});

describe('download manager fixes', () => {
  it('matches a refreshed link by provider, type and quality', () => {
    const wanted = { provider: 'P', streamType: 'file' as const, quality: 1080, sourceTitle: 'B' };
    const list = [
      source({ quality: 720, title: 'B' }),
      source({ quality: 1080, title: 'A' }),
      source({ quality: 1080, title: 'B', url: `${HOST}b.mp4` }),
    ];
    assert.equal(pickRefreshedSource(wanted, list)?.url, `${HOST}b.mp4`);
    assert.equal(pickRefreshedSource({ ...wanted, sourceTitle: 'gone' }, list), null);
    assert.equal(pickRefreshedSource({ ...wanted, quality: 480 }, list), null);
  });

  it('keeps the partial file path across pause and resume, and ignores the old task', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvstream-dl-'));
    const { db, close } = openTestDrizzleDb(path.join(dir, 'test.db'));
    try {
      migrateDatabase(db);
      const started: DownloadRecord[] = [];
      const failOld: (() => void)[] = [];
      const executor: DownloadExecutor = {
        getFreeDiskBytes: async () => null,
        createTempPath: (id) => path.join(dir, `${id}.part`),
        createFinalPath: (id) => path.join(dir, id),
        moveToFinal: async () => {},
        deleteSafely: async () => {},
        fileExists: () => true,
        createTask(rec) {
          started.push(rec);
          let fail: (e: Error) => void;
          const promise = new Promise<never>((_, reject) => (fail = reject));
          failOld.push(() => fail(new Error('late failure')));
          return { start: () => promise, pause: async () => {}, cancel: async () => {} };
        },
      };
      const manager = new DownloadManager({ store: new DownloadStore(db), executor });
      const { id } = await manager.enqueue('T', source());
      await manager.pause(id);
      void manager.resume(id);
      await new Promise((r) => setTimeout(r, 10));
      assert.equal(started.length, 2);
      assert.equal(started[1]!.tempPath, started[0]!.tempPath);

      failOld[0]!();
      await new Promise((r) => setTimeout(r, 10));
      assert.equal(manager.list()[0]!.status, 'downloading');
    } finally {
      close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('marks older playlist-only HLS downloads as failed when upgrading', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvstream-dl-'));
    const { db, close } = openTestDrizzleDb(path.join(dir, 'test.db'));
    try {
      migrateDatabase(db, 3);
      db.run(
        `INSERT INTO downloads (id,title,origin,plugin_id,provider,url,stream_type,headers,status,local_path,created_at,updated_at)
         VALUES ('old','T','nuvio','p','P','u','hls','{}','completed','/x.m3u8',1,1)`,
      );
      migrateDatabase(db);
      assert.equal(getUserVersion(db), LATEST_SCHEMA_VERSION);
      const upgraded = new DownloadStore(db).get('old')!;
      assert.equal(upgraded.status, 'failed');
      assert.equal(upgraded.localPath, null);
      assert.deepEqual(upgraded.subtitles, []);
    } finally {
      close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
