import type { StreamSource } from '../sources/types.ts';
import { DownloadStore } from './downloadStore.ts';
import {
  type DownloadExecutor,
  type DownloadRecord,
  type DownloadTaskHandle,
  DownloadValidationError,
  type RefreshSourceFn,
  isExpiredLinkError,
} from './types.ts';

export type DownloadManagerOptions = {
  store: DownloadStore;
  executor: DownloadExecutor;
  refreshSource?: RefreshSourceFn;
  onChange?: (records: DownloadRecord[]) => void;
  clock?: () => number;
};

const DISK_HEADROOM_BYTES = 50 * 1024 * 1024; // 50 MB safety margin

function makeDownloadId(source: StreamSource, nowMs: number): string {
  const safe = source.id.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${safe}-${nowMs}`;
}

export class DownloadManager {
  readonly store: DownloadStore;
  private readonly executor: DownloadExecutor;
  private readonly refreshSource?: RefreshSourceFn;
  private readonly onChange?: (records: DownloadRecord[]) => void;
  private readonly clock: () => number;
  private readonly handles = new Map<string, DownloadTaskHandle>();

  constructor(options: DownloadManagerOptions) {
    this.store = options.store;
    this.executor = options.executor;
    this.refreshSource = options.refreshSource;
    this.onChange = options.onChange;
    this.clock = options.clock ?? Date.now;
  }

  private emit(): void {
    this.onChange?.(this.store.list());
  }

  list(): DownloadRecord[] {
    return this.store.list();
  }

  /** Converts any interrupted `downloading` entries back to `paused` on startup (DL-3, T4.3). */
  recover(): number {
    const count = this.store.recoverInterrupted(this.clock());
    if (count > 0) this.emit();
    return count;
  }

  async enqueue(title: string, source: StreamSource): Promise<DownloadRecord> {
    if (source.drm) {
      throw new DownloadValidationError('DRM_UNSUPPORTED', 'DRM-protected streams cannot be downloaded.');
    }
    if (!source.downloadable) {
      throw new DownloadValidationError(
        'DOWNLOAD_UNSUPPORTED',
        `${source.provider} does not allow downloading this stream.`,
      );
    }
    if (source.type === 'torrent') {
      throw new DownloadValidationError('TORRENT_UNSUPPORTED', 'Torrent streams cannot be downloaded.');
    }

    if (source.sizeBytes && source.sizeBytes > 0) {
      const free = await this.executor.getFreeDiskBytes();
      if (free !== null && free < source.sizeBytes + DISK_HEADROOM_BYTES) {
        throw new DownloadValidationError(
          'INSUFFICIENT_SPACE',
          `Not enough free storage space for ${title}.`,
        );
      }
    }

    const now = this.clock();
    const id = makeDownloadId(source, now);
    const tempPath = this.executor.createTempPath(id, source.type);
    const record: DownloadRecord = {
      id,
      title: title.trim() || source.provider,
      origin: source.origin,
      pluginId: source.pluginId,
      provider: source.provider,
      url: source.url,
      streamType: source.type,
      headers: source.headers,
      drm: source.drm,
      downloadable: source.downloadable,
      status: 'queued',
      localPath: null,
      tempPath,
      bytesDownloaded: 0,
      totalBytes: source.sizeBytes ?? null,
      refreshAttempted: false,
      error: null,
      createdAt: now,
      updatedAt: now,
    };

    this.store.upsert(record);
    this.emit();
    void this.startInternal(id);
    return this.store.get(id)!;
  }

  async pause(id: string): Promise<void> {
    const record = this.store.get(id);
    if (!record) return;
    const handle = this.handles.get(id);
    if (handle) {
      this.handles.delete(id);
      await handle.pause();
    }
    this.store.upsert({
      ...record,
      status: 'paused',
      updatedAt: this.clock(),
    });
    this.emit();
  }

  async resume(id: string): Promise<void> {
    const record = this.store.get(id);
    if (!record) return;
    if (record.status === 'completed') return;
    this.store.upsert({
      ...record,
      status: 'queued',
      error: null,
      updatedAt: this.clock(),
    });
    this.emit();
    await this.startInternal(id);
  }

  async retry(id: string): Promise<void> {
    const record = this.store.get(id);
    if (!record) return;
    this.store.upsert({
      ...record,
      status: 'queued',
      error: null,
      updatedAt: this.clock(),
    });
    this.emit();
    await this.startInternal(id);
  }

  async cancel(id: string): Promise<void> {
    const record = this.store.get(id);
    if (!record) return;
    const handle = this.handles.get(id);
    if (handle) {
      this.handles.delete(id);
      await handle.cancel();
    }
    await this.executor.deleteSafely(record.tempPath);
    this.store.upsert({
      ...record,
      status: 'canceled',
      localPath: null,
      tempPath: null,
      error: null,
      updatedAt: this.clock(),
    });
    this.emit();
  }

  async delete(id: string): Promise<void> {
    const record = this.store.get(id);
    if (!record) return;
    const handle = this.handles.get(id);
    if (handle) {
      this.handles.delete(id);
      await handle.cancel();
    }
    await this.executor.deleteSafely(record.tempPath);
    await this.executor.deleteSafely(record.localPath);
    this.store.delete(id);
    this.emit();
  }

  /** Builds a playable offline `StreamSource` for a completed download (DL-7, T4.7). */
  toOfflineStreamSource(id: string): StreamSource | null {
    const record = this.store.get(id);
    if (!record || record.status !== 'completed' || !record.localPath) return null;
    if (!this.executor.fileExists(record.localPath)) return null;
    return {
      id: `offline:${record.id}`,
      origin: record.origin,
      pluginId: record.pluginId,
      provider: `${record.provider} (Offline)`,
      title: record.title,
      url: record.localPath,
      type: record.streamType,
      sizeBytes: record.totalBytes ?? undefined,
      headers: {},
      subtitles: [],
      drm: false,
      downloadable: false,
    };
  }

  async startInternal(id: string): Promise<void> {
    const current = this.store.get(id);
    if (!current || current.status === 'completed' || current.status === 'canceled') return;
    if (this.handles.has(id)) return;

    const tempPath = current.tempPath ?? this.executor.createTempPath(id, current.streamType);
    const active: DownloadRecord = {
      ...current,
      tempPath,
      status: 'downloading',
      error: null,
      updatedAt: this.clock(),
    };
    this.store.upsert(active);
    this.emit();

    const handle = this.executor.createTask(active, (bytesDownloaded, totalBytes) => {
      const latest = this.store.get(id);
      if (!latest || latest.status !== 'downloading') return;
      this.store.upsert({
        ...latest,
        bytesDownloaded,
        totalBytes: totalBytes ?? latest.totalBytes,
        updatedAt: this.clock(),
      });
      this.emit();
    });

    this.handles.set(id, handle);
    try {
      const result = await handle.start();
      // If paused or canceled while running, do not overwrite state or mark complete.
      const after = this.store.get(id);
      if (!after || after.status !== 'downloading') return;

      const finalPath = this.executor.createFinalPath(id, after.streamType);
      await this.executor.moveToFinal(tempPath, finalPath);
      this.store.upsert({
        ...after,
        status: 'completed',
        localPath: finalPath,
        tempPath: null,
        bytesDownloaded: result.bytesDownloaded,
        totalBytes: result.totalBytes ?? result.bytesDownloaded,
        error: null,
        updatedAt: this.clock(),
      });
      this.emit();
    } catch (err) {
      const after = this.store.get(id);
      if (!after || after.status === 'paused' || after.status === 'canceled') return;

      // DL-4 / T4.4: refresh expired link exactly once.
      if (isExpiredLinkError(err) && !after.refreshAttempted && this.refreshSource) {
        this.handles.delete(id);
        this.store.upsert({
          ...after,
          refreshAttempted: true,
          updatedAt: this.clock(),
        });
        const refreshed = await this.refreshSource(after).catch(() => null);
        if (refreshed) {
          this.store.upsert({
            ...after,
            url: refreshed.url,
            headers: refreshed.headers,
            refreshAttempted: true,
            status: 'queued',
            error: null,
            updatedAt: this.clock(),
          });
          this.emit();
          await this.startInternal(id);
          return;
        }
      }

      const msg = err instanceof Error ? err.message : String(err);
      this.store.upsert({
        ...after,
        status: 'failed',
        error: msg,
        updatedAt: this.clock(),
      });
      this.emit();
    } finally {
      this.handles.delete(id);
    }
  }
}
