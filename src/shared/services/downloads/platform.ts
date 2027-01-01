import engine from '@engine';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { Directory, DownloadTask, File, Paths } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import ky from 'ky';
import { PermissionsAndroid, Platform } from 'react-native';

import { loadSubtitleText } from '@/shared/services/player/load-subtitle';
import { migrateDatabase, PluginStore } from '@/shared/services/plugins/database';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { recordErrorReport } from '@/shared/services/errorReports/platform';
import { getDownloadViewer } from '@/shared/services/profiles/profile-store';
import { schema } from '@/shared/services/plugins/schema';
import { createSourceResolverRuntime } from '@/shared/services/sources/platform';
import { resolveSources } from '@/shared/services/sources/source-resolver';
import type { StreamSource, StreamType } from '@/shared/services/sources/types';
import { providerSwitchText } from './download-error';
import { DownloadManager } from './download-manager';
import { DownloadStore } from './download-store';
import { getDownloadPreferences } from './preferences';
import { type ExportPlan, planDashExport, planHlsExport } from './export-plan';
import { createNotificationTracker } from './notifications';
import { createSpeedTracker } from './progress';
import { pickRefreshedSource, refreshProvider } from './refresh-source';
import { findDownloadSource } from './season-download';
import { type SegmentedIo, createSegmentedTask } from './segmented/segmented-task';
import type { DownloadExecutor, DownloadRecord, DownloadTaskHandle } from './types';

const isSegmented = (type: StreamType) => type === 'hls' || type === 'dash';

function safeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9._-]/g, '_');
}

const segmentedIo: SegmentedIo = {
  async fetchText(url, headers, signal) {
    // Timers do not run while the app is in the background, so ky's timeout and retry are off.
    const response = await ky.get(url, { headers, signal, timeout: false, retry: 0, throwHttpErrors: false });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return { text: await response.text(), url: response.url || url };
  },
  async downloadFile(url, path, headers, signal) {
    const partial = new File(`${path}.tmp`);
    await File.downloadFileAsync(url, partial, { headers, signal, idempotent: true });
    const size = partial.size;
    await partial.move(new File(path), { overwrite: true });
    return size;
  },
  fileSize(path) {
    const file = new File(path);
    return file.exists ? file.size : null;
  },
  async readText(path) {
    const file = new File(path);
    return file.exists ? file.text() : null;
  },
  async writeText(path, text) {
    const file = new File(path);
    file.create({ intermediates: true, overwrite: true });
    await file.write(text);
  },
  async resetFolder(path) {
    const folder = new Directory(path);
    if (folder.exists) folder.delete();
    folder.create({ intermediates: true });
  },
  getFreeDiskBytes,
};

async function getFreeDiskBytes(): Promise<number | null> {
  try {
    const free = Paths.availableDiskSpace;
    return Number.isFinite(free) && free >= 0 ? free : null;
  } catch {
    return null;
  }
}

/** Downloads one file, continuing a partial one when the server allows it. */
function createFileTask(
  record: DownloadRecord,
  onProgress: (bytesDownloaded: number, totalBytes: number | null) => void,
): DownloadTaskHandle {
  const dest = new File(record.tempPath!);
  let total: number | null = null;
  let changed = false;
  let task: DownloadTask;

  const run = async (offset: number) => {
    const options = {
      headers: record.headers,
      onProgress({ bytesWritten, totalBytes }: { bytesWritten: number; totalBytes: number }) {
        if (totalBytes > 0) total = totalBytes;
        // A different length means the server's file changed, so the partial file is useless.
        if (offset > 0 && total !== null && record.totalBytes !== null && total !== record.totalBytes) {
          changed = true;
          task.cancel();
          return;
        }
        onProgress(bytesWritten, total);
      },
    };
    task =
      offset > 0
        ? DownloadTask.fromSavable(
            { url: record.url, fileUri: dest.uri, isDirectory: false, resumeData: String(offset) },
            options,
          )
        : File.createDownloadTask(record.url, dest, options);
    const file = offset > 0 ? await task.resumeAsync() : await task.downloadAsync();
    if (!file) throw new Error('Download paused');
    return file.size;
  };

  return {
    async start() {
      const offset = dest.exists ? dest.size : 0;
      let size: number;
      try {
        size = await run(offset);
      } catch (err) {
        // 416: the partial file is already as long as the server's file, or longer.
        if (offset === 0 || !(changed || /\b416\b/.test(String(err)))) throw err;
        size = await run(0);
      }
      return { bytesDownloaded: size, totalBytes: size };
    },
    async pause() {
      await task.pauseAsync();
    },
    async cancel() {
      task.cancel();
    },
  };
}

function createExpoDownloadExecutor(connections: () => number): DownloadExecutor {
  const rootDir = new Directory(Paths.document, 'downloads');
  const tmpDir = new Directory(rootDir, 'part');
  const doneDir = new Directory(rootDir, 'files');
  const subsDir = new Directory(rootDir, 'subtitles');

  const ensureDirs = () => {
    for (const dir of [rootDir, tmpDir, doneDir, subsDir]) dir.create({ intermediates: true, idempotent: true });
  };
  ensureDirs();

  return {
    getFreeDiskBytes,
    createTempPath(id, streamType) {
      ensureDirs();
      // A segmented stream is a folder; anything else is a single file.
      return isSegmented(streamType)
        ? new Directory(tmpDir, `${safeId(id)}.${streamType}`).uri
        : new File(tmpDir, `${safeId(id)}.mp4.part`).uri;
    },
    createFinalPath(id, streamType) {
      ensureDirs();
      return isSegmented(streamType)
        ? new File(doneDir, safeId(id), streamType === 'dash' ? 'index.mpd' : 'index.m3u8').uri
        : new File(doneDir, `${safeId(id)}.mp4`).uri;
    },
    async moveToFinal(tempPath, finalPath) {
      ensureDirs();
      const final = new File(finalPath);
      if (/\/index\.(m3u8|mpd)$/.test(finalPath)) {
        const folder = final.parentDirectory;
        if (folder.exists) folder.delete();
        await new Directory(tempPath).move(folder);
      } else {
        await new File(tempPath).move(final, { overwrite: true });
      }
    },
    async deleteSafely(path) {
      if (!path) return;
      try {
        const file = new File(path);
        const folder = /\/index\.(m3u8|mpd)$/.test(path) ? file.parentDirectory : new Directory(path);
        if (folder.exists) folder.delete();
        else if (file.exists) file.delete();
      } catch {
        // Best-effort cleanup.
      }
    },
    fileExists(path) {
      if (!path) return false;
      try {
        return new File(path).exists;
      } catch {
        return false;
      }
    },
    async saveSubtitles(id, tracks) {
      ensureDirs();
      const saved = await Promise.all(
        tracks.map(async (track, i) => {
          try {
            const file = new File(subsDir, `${safeId(id)}_${i}.txt`);
            const text = await loadSubtitleText(track);
            file.create({ intermediates: true, overwrite: true });
            await file.write(text);
            return { url: file.uri, language: track.language };
          } catch {
            return null;
          }
        }),
      );
      return saved.filter((t) => t !== null);
    },
    createTask(record, onProgress) {
      ensureDirs();
      return isSegmented(record.streamType)
        ? createSegmentedTask(record, segmentedIo, onProgress, connections())
        : createFileTask(record, onProgress);
    },
  };
}

/** Free space left on the phone, for the Downloads screen. */
export const getFreeSpace = getFreeDiskBytes;

/** Total and free device storage in bytes, for the Internal Storage bar on the Downloads screen. */
export async function getStorageStats(): Promise<{ total: number; free: number } | null> {
  try {
    const total = Paths.totalDiskSpace;
    const free = Paths.availableDiskSpace;
    if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(free) || free < 0) return null;
    return { total, free: Math.min(free, total) };
  } catch {
    return null;
  }
}

/** Where the parts of a finished download are, with paths the native side can open. */
async function planExport(record: DownloadRecord): Promise<ExportPlan> {
  const local = record.localPath!;
  if (!isSegmented(record.streamType)) {
    // The saved file is always named .mp4, so the source's own extension is preferred.
    const extension = /\.(mkv|webm|avi)(?=$|\?)/i.exec(record.url)?.[1]?.toLowerCase() ?? 'mp4';
    return { tracks: [[{ path: local }]], extension };
  }
  const folder = new File(local).parentDirectory;
  const read = (name: string) => new File(folder, name).text();
  const plan =
    record.streamType === 'hls'
      ? await planHlsExport(read)
      : planDashExport(await read('index.mpd'), folder.list().map((entry) => entry.name));
  const uri = (name: string) => new File(folder, name).uri;
  return {
    ...plan,
    tracks: plan.tracks.map((track) =>
      track.map((part) => ({
        ...part,
        path: uri(part.path),
        key: part.key && !part.key.startsWith('data:') ? uri(part.key) : part.key,
      })),
    ),
  };
}

/** Copies a finished download to the phone's Downloads folder and returns where it went. */
export async function saveToPhone(record: DownloadRecord): Promise<string> {
  if (record.status !== 'completed' || !record.localPath) throw new Error('This download is not finished.');
  if (Platform.OS === 'android' && Number(Platform.Version) < 29) {
    const answer = await PermissionsAndroid.request('android.permission.WRITE_EXTERNAL_STORAGE');
    if (answer !== PermissionsAndroid.RESULTS.GRANTED) throw new Error('Allow storage access to save to the phone.');
  }
  const plan = await planExport(record);
  // Joining video and audio needs a working copy as well as the saved file.
  const needed = record.bytesDownloaded * (plan.tracks.length > 1 ? 2.2 : 1.05);
  const free = await getFreeDiskBytes();
  if (free !== null && free < needed) throw new Error('Not enough free storage space to save this.');
  const { extension } = plan;
  const mime = { mkv: 'video/x-matroska', webm: 'video/webm', avi: 'video/x-msvideo', ts: 'video/mp2t' }[extension];
  return engine.saveToDownloads(plan.tracks, `${record.title}.${extension}`, mime ?? 'video/mp4');
}

async function refreshSource(record: DownloadRecord): Promise<StreamSource | null> {
  if (!record.mediaRef) return null;
  const plugins = (await getPluginManager()).listInstalledPlugins().filter((p) => p.id === record.pluginId);
  const runtime = await createSourceResolverRuntime();
  const listAddons = runtime.listAddons!;
  // A plugin's download is not refreshed from an add-on that happens to share its name.
  runtime.listAddons = () => {
    if (record.origin !== 'addon') return [];
    const all = listAddons();
    const own = all.filter((a) => a.id === record.providerId);
    return own.length ? own : all;
  };
  const { sources } = await resolveSources(record.mediaRef, {
    plugins,
    runtime,
    only: refreshProvider(record, plugins),
    onEvent: () => undefined,
  });
  return pickRefreshedSource(record, sources);
}

async function findAlternative(record: DownloadRecord, triedProviders: string[]): Promise<StreamSource | null> {
  const ref = record.mediaRef;
  if (!ref) return null;
  const plugins = (await getPluginManager()).listInstalledPlugins();
  const runtime = await createSourceResolverRuntime();
  return findDownloadSource(
    (onSource, signal) =>
      resolveSources(ref, {
        plugins,
        runtime,
        signal,
        onEvent: (event) => {
          if (event.kind === 'source' && !triedProviders.includes(event.source.provider)) onSource(event.source);
        },
      }),
    { signal: new AbortController().signal, maxHeight: record.quality ?? undefined },
  );
}

let keepAliveTitle: string | null = null;

/** Keeps Android from stopping the app while downloads run with the screen off (DL-3). */
function updateKeepAlive(records: DownloadRecord[]): void {
  if (Platform.OS !== 'android') return;
  const active = records.filter((r) => r.status === 'downloading' || r.status === 'queued');
  const title = active.length === 0 ? null : active.length === 1 ? active[0]!.title : `${active.length} downloads`;
  if (title === keepAliveTitle) return;
  keepAliveTitle = title;
  // Android may refuse to start the service, for example from the background. Downloads still run.
  void (title ? engine.startDownloadService(title) : engine.stopDownloadService()).catch(() => undefined);
}

const speeds = createSpeedTracker();

/** Bytes per second of a running download, or null when unknown. */
export const getDownloadSpeed = (id: string) => speeds.speed(id, Date.now());

const trackNotifications = createNotificationTracker();

function updateNotifications(records: DownloadRecord[]): void {
  if (Platform.OS !== 'android') return;
  const { show, dismiss } = trackNotifications(records, Date.now(), getDownloadSpeed);
  for (const n of show) engine.showDownloadNotification(n.id, n.title, n.text, n.progress, n.state);
  for (const id of dismiss) engine.dismissDownloadNotification(id);
}

/** Asks to show download progress; downloads work without it. */
export async function requestDownloadNotifications(): Promise<void> {
  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
    await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS').catch(() => undefined);
  }
}

let singleton: DownloadManager | null = null;
const listeners = new Set<(records: DownloadRecord[]) => void>();

export function subscribeDownloads(listener: (records: DownloadRecord[]) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const noticeListeners = new Set<(text: string) => void>();

/** Short messages about downloads, for the app to show while it is open. */
export function subscribeDownloadNotices(listener: (text: string) => void): () => void {
  noticeListeners.add(listener);
  return () => {
    noticeListeners.delete(listener);
  };
}

export async function getDownloadManager(): Promise<DownloadManager> {
  if (!singleton) {
    const sqlite = SQLite.openDatabaseSync('nuvstream.db');
    const db = drizzle(sqlite, { schema });
    migrateDatabase(db);
    const store = new DownloadStore(db);
    const settings = new PluginStore(db);
    const reportedFailedIds = new Set<string>();
    singleton = new DownloadManager({
      store,
      executor: createExpoDownloadExecutor(() => getDownloadPreferences(settings).connections),
      maxActive: () => getDownloadPreferences(settings).parallel,
      getViewer: () => getDownloadViewer(settings),
      refreshSource,
      findAlternative,
      onProviderChange(record, from) {
        const text = providerSwitchText(record.title, from, record.provider);
        noticeListeners.forEach((cb) => cb(text));
      },
      onChange(records) {
        for (const record of records) {
          if (record.status === 'failed' && !reportedFailedIds.has(record.id)) {
            reportedFailedIds.add(record.id);
            recordErrorReport({
              category: 'download_error',
              error: record.error ?? 'Download failed',
              context: {
                operation: 'download',
                pluginId: record.pluginId,
                mediaTitle: record.title,
                extra: { streamType: record.streamType },
              },
            });
          } else if (record.status !== 'failed') {
            reportedFailedIds.delete(record.id);
          }
        }
        speeds.update(records, Date.now());
        updateKeepAlive(records);
        updateNotifications(records);
        listeners.forEach((cb) => cb(records));
      },
    });
    const manager = singleton;
    // Downloads made by earlier builds recorded only part of their size.
    manager.repairSizes((record) =>
      isSegmented(record.streamType) ? new File(record.localPath!).parentDirectory.size : null,
    );
    if (Platform.OS === 'android') {
      engine.dismissDownloadNotifications();
      engine.addListener('onDownloadAction', ({ id, action }) => {
        if (action === 'pause') void manager.pause(id);
        else if (action === 'resume') void manager.resume(id);
        else void manager.delete(id);
      });
    }
    for (const id of manager.recover()) void manager.resume(id);
    updateNotifications(manager.list());
  }
  return singleton;
}
