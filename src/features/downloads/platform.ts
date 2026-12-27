import { drizzle } from 'drizzle-orm/expo-sqlite';
import { Directory, File, Paths } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';

import { migrateDatabase } from '../plugins/database';
import { schema } from '../plugins/schema';
import type { StreamType } from '../sources/types';
import { DownloadManager } from './downloadManager';
import { DownloadStore } from './downloadStore';
import type { DownloadExecutor, DownloadRecord, DownloadTaskHandle } from './types';

function safeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function extForStreamType(streamType: StreamType): string {
  if (streamType === 'hls') return 'm3u8';
  if (streamType === 'dash') return 'mpd';
  return 'mp4';
}

function createExpoDownloadExecutor(): DownloadExecutor {
  const rootDir = new Directory(Paths.document, 'downloads');
  const tmpDir = new Directory(rootDir, 'part');
  const doneDir = new Directory(rootDir, 'files');

  const ensureDirs = () => {
    rootDir.create({ intermediates: true, idempotent: true });
    tmpDir.create({ intermediates: true, idempotent: true });
    doneDir.create({ intermediates: true, idempotent: true });
  };
  ensureDirs();

  return {
    async getFreeDiskBytes() {
      try {
        const free = Paths.availableDiskSpace;
        return Number.isFinite(free) && free >= 0 ? free : null;
      } catch {
        return null;
      }
    },
    createTempPath(id, streamType) {
      ensureDirs();
      return new File(tmpDir, `${safeId(id)}.${extForStreamType(streamType)}.part`).uri;
    },
    createFinalPath(id, streamType) {
      ensureDirs();
      return new File(doneDir, `${safeId(id)}.${extForStreamType(streamType)}`).uri;
    },
    async moveToFinal(tempPath, finalPath) {
      ensureDirs();
      const src = new File(tempPath);
      const dst = new File(finalPath);
      if (dst.exists) dst.delete();
      await src.move(dst, { overwrite: true });
    },
    async deleteSafely(path) {
      if (!path) return;
      try {
        const file = new File(path);
        if (file.exists) file.delete();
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
    createTask(record, onProgress): DownloadTaskHandle {
      ensureDirs();
      const dest = new File(record.tempPath ?? new File(tmpDir, `${safeId(record.id)}.part`).uri);
      let lastBytes = record.bytesDownloaded;
      let lastTotal: number | null = record.totalBytes;

      const task = File.createDownloadTask(record.url, dest, {
        headers: record.headers,
        onProgress({ bytesWritten, totalBytes }) {
          lastBytes = bytesWritten;
          lastTotal = totalBytes > 0 ? totalBytes : lastTotal;
          onProgress(lastBytes, lastTotal);
        },
      });

      return {
        async start() {
          const result = await task.downloadAsync();
          if (!result) {
            throw new Error('Download paused');
          }
          const finalBytes = result.size > 0 ? result.size : lastBytes;
          return { bytesDownloaded: finalBytes, totalBytes: lastTotal ?? finalBytes };
        },
        async pause() {
          await task.pauseAsync().catch(() => undefined);
        },
        async cancel() {
          task.cancel();
        },
      };
    },
  };
}

let singleton: DownloadManager | null = null;
const listeners = new Set<(records: DownloadRecord[]) => void>();

export function subscribeDownloads(listener: (records: DownloadRecord[]) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function getDownloadManager(): Promise<DownloadManager> {
  if (!singleton) {
    const sqlite = SQLite.openDatabaseSync('nuvstream.db');
    const db = drizzle(sqlite, { schema });
    migrateDatabase(db);
    const store = new DownloadStore(db);
    singleton = new DownloadManager({
      store,
      executor: createExpoDownloadExecutor(),
      onChange(records) {
        listeners.forEach((cb) => cb(records));
      },
    });
    singleton.recover();
  }
  return singleton;
}
