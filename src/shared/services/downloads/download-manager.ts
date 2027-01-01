import type { MediaRef, StreamSource } from '../sources/types.ts';
import { withDefaultUserAgent } from '../sources/user-agent.ts';
import { DownloadStore } from './download-store.ts';
import { sameMedia } from './library.ts';
import { type DownloadViewer, downloadOwners, isVisible } from './sharing.ts';
import {
  type DownloadExecutor,
  type DownloadMeta,
  type DownloadRecord,
  type DownloadTaskHandle,
  DownloadValidationError,
  type FindAlternativeFn,
  type RefreshSourceFn,
  isExpiredLinkError,
  shouldChangeProvider,
} from './types.ts';

export type DownloadManagerOptions = {
  store: DownloadStore;
  executor: DownloadExecutor;
  refreshSource?: RefreshSourceFn;
  findAlternative?: FindAlternativeFn;
  /** A download has moved from the provider named `from` to the one now on the record. */
  onProviderChange?: (record: DownloadRecord, from: string) => void;
  onChange?: (records: DownloadRecord[]) => void;
  clock?: () => number;
  /** Downloads that may run at once; the rest wait their turn. */
  maxActive?: number | (() => number);
  /** The profile in use. Without it, downloads belong to everyone. */
  getViewer?: () => DownloadViewer;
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
  private readonly findAlternative?: FindAlternativeFn;
  private readonly onProviderChange?: DownloadManagerOptions['onProviderChange'];
  /** Providers that have failed each download since it was last started by hand. */
  private readonly triedProviders = new Map<string, Set<string>>();
  private readonly onChange?: (records: DownloadRecord[]) => void;
  private readonly clock: () => number;
  private readonly maxActive: () => number;
  private readonly handles = new Map<string, DownloadTaskHandle>();
  private readonly getViewer?: () => DownloadViewer;
  /** Tasks still winding down. A new task must not write to the same file until these finish. */
  private readonly stopping = new Map<string, Promise<void>>();

  constructor(options: DownloadManagerOptions) {
    this.store = options.store;
    this.executor = options.executor;
    this.refreshSource = options.refreshSource;
    this.findAlternative = options.findAlternative;
    this.onProviderChange = options.onProviderChange;
    this.onChange = options.onChange;
    this.getViewer = options.getViewer;
    this.clock = options.clock ?? Date.now;
    const { maxActive = Number.POSITIVE_INFINITY } = options;
    this.maxActive = typeof maxActive === 'function' ? maxActive : () => maxActive;
  }

  private emit(): void {
    this.onChange?.(this.store.list());
  }

  list(): DownloadRecord[] {
    return this.store.list();
  }

  /** Converts any interrupted downloads back to `paused` on startup, and returns their IDs (DL-3, T4.3). */
  recover(): string[] {
    const ids = this.store.recoverInterrupted(this.clock());
    if (ids.length > 0) this.emit();
    return ids;
  }

  /** Corrects the size of finished downloads from what is actually on disk. */
  repairSizes(measure: (record: DownloadRecord) => number | null): void {
    for (const record of this.store.list()) {
      if (record.status !== 'completed' || !record.localPath || !this.executor.fileExists(record.localPath)) continue;
      const size = measure(record);
      // The folder also holds the small playlists, so only a clear shortfall is corrected.
      if (size && size > record.bytesDownloaded * 1.05) {
        this.update(record.id, { bytesDownloaded: size, totalBytes: size });
      }
    }
  }

  /** The download already held for this movie or episode: finished first, then running, then the rest. */
  private findExisting(mediaRef: MediaRef | null): DownloadRecord | null {
    if (!mediaRef) return null;
    const rank = (r: DownloadRecord) =>
      r.status === 'completed' ? 0 : r.status === 'downloading' || r.status === 'queued' ? 1 : 2;
    const matches = this.store.list().filter((r) => r.mediaRef && sameMedia(r.mediaRef, mediaRef));
    return matches.sort((a, b) => rank(a) - rank(b))[0] ?? null;
  }

  /** Starts a download. A movie or episode is only ever held once, as in CloudStream. */
  async enqueue(
    title: string,
    source: StreamSource,
    mediaRef: MediaRef | null = null,
    meta: DownloadMeta | null = null,
  ): Promise<DownloadRecord> {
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

    // Nothing may be awaited between this check and saving the new record, or a double tap gets two.
    const viewer = this.getViewer?.();
    let profileIds = viewer ? [viewer.profileId] : [];
    const existing = this.findExisting(mediaRef);
    if (existing) {
      // One copy serves every profile, so another profile asking for it is only added to it.
      let joined = false;
      if (viewer) {
        const owners = downloadOwners(existing, viewer);
        joined = !isVisible(existing, viewer);
        profileIds = owners.length === 0 || owners.includes(viewer.profileId) ? owners : [...owners, viewer.profileId];
        if (profileIds.length > owners.length) this.update(existing.id, { profileIds });
      }
      if (existing.status === 'downloading' || existing.status === 'queued') {
        if (joined) return this.store.get(existing.id)!;
        throw new DownloadValidationError('ALREADY_DOWNLOADING', `${existing.title} is already downloading.`);
      }
      if (existing.status === 'completed' && this.executor.fileExists(existing.localPath)) {
        if (joined) return this.store.get(existing.id)!;
        throw new DownloadValidationError('ALREADY_DOWNLOADED', `${existing.title} is already downloaded.`);
      }
      if ((existing.status === 'paused' || existing.status === 'failed') && existing.url === source.url) {
        void this.resume(existing.id);
        return this.store.get(existing.id)!;
      }
      // Another source was picked for an unfinished download, so it takes that one's place.
      void this.discard(existing.id);
    }

    const now = this.clock();
    const id = makeDownloadId(source, now);
    const tempPath = this.executor.createTempPath(id, source.type);
    const record: DownloadRecord = {
      id,
      title: title.trim() || source.provider,
      origin: source.origin,
      pluginId: source.pluginId,
      providerId: source.providerId ?? null,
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
      quality: source.quality ?? null,
      sourceTitle: source.title ?? null,
      mediaRef,
      meta,
      subtitles: source.subtitles,
      profileIds,
      createdAt: now,
      updatedAt: now,
    };

    this.store.upsert(record);
    this.emit();
    void this.startInternal(id);
    return this.store.get(id)!;
  }

  /** Detaches the running task, so its result is ignored, and waits until it has stopped. */
  private async stopTask(id: string, how: 'pause' | 'cancel'): Promise<void> {
    const handle = this.handles.get(id);
    if (handle) {
      this.handles.delete(id);
      const stopped = handle[how]().catch(() => undefined);
      this.stopping.set(id, stopped);
      await stopped;
      if (this.stopping.get(id) === stopped) this.stopping.delete(id);
      this.fill();
    } else {
      await this.stopping.get(id);
    }
  }

  /** Starts the longest-waiting downloads while there is room. */
  fill(): void {
    const waiting = this.store
      .list()
      .filter((r) => r.status === 'queued' && !this.handles.has(r.id))
      .sort((a, b) => a.createdAt - b.createdAt);
    for (const record of waiting) {
      if (this.handles.size >= this.maxActive()) return;
      void this.startInternal(record.id);
    }
  }

  private update(id: string, changes: Partial<DownloadRecord>): DownloadRecord | null {
    const record = this.store.get(id);
    if (!record) return null;
    const next = { ...record, ...changes, updatedAt: this.clock() };
    this.store.upsert(next);
    this.emit();
    return next;
  }

  async pause(id: string): Promise<void> {
    const record = this.store.get(id);
    if (!record || (record.status !== 'downloading' && record.status !== 'queued')) return;
    this.update(id, { status: 'paused' });
    await this.stopTask(id, 'pause');
  }

  async resume(id: string): Promise<void> {
    const record = this.store.get(id);
    if (!record || record.status === 'completed' || this.handles.has(id)) return;
    // A link may expire again long after it was first refreshed, so each start may refresh once.
    this.update(id, { status: 'queued', error: null, refreshAttempted: false });
    this.triedProviders.delete(id);
    await this.startInternal(id);
  }

  async retry(id: string): Promise<void> {
    await this.resume(id);
  }

  async cancel(id: string): Promise<void> {
    const record = this.store.get(id);
    if (!record) return;
    this.update(id, { status: 'canceled' });
    await this.stopTask(id, 'cancel');
    await this.executor.deleteSafely(record.tempPath);
    this.update(id, { localPath: null, tempPath: null, bytesDownloaded: 0, error: null });
  }

  /** Removes a download for this profile. The files stay while another profile still has it. */
  async delete(id: string): Promise<void> {
    const record = this.store.get(id);
    const viewer = this.getViewer?.();
    if (record && viewer && !viewer.shared) {
      const others = downloadOwners(record, viewer).filter((p) => p !== viewer.profileId);
      if (others.length > 0) {
        this.update(id, { profileIds: others });
        return;
      }
    }
    await this.discard(id);
  }

  private async discard(id: string): Promise<void> {
    const record = this.store.get(id);
    if (!record) return;
    this.store.delete(id);
    this.triedProviders.delete(id);
    this.emit();
    await this.stopTask(id, 'cancel');
    await this.executor.deleteSafely(record.tempPath);
    await this.executor.deleteSafely(record.localPath);
    if (record.status === 'completed') {
      for (const track of record.subtitles) await this.executor.deleteSafely(track.url);
    }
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
      subtitles: record.subtitles,
      drm: false,
      downloadable: false,
    };
  }

  async startInternal(id: string): Promise<void> {
    await this.stopping.get(id);
    const current = this.store.get(id);
    if (!current || current.status !== 'queued' || this.handles.has(id)) return;
    if (this.handles.size >= this.maxActive()) return;

    const tempPath = current.tempPath ?? this.executor.createTempPath(id, current.streamType);
    const active = this.update(id, { tempPath, status: 'downloading', error: null })!;

    let handle: DownloadTaskHandle;
    // Pausing, canceling or deleting detaches the handle, so a late result cannot change anything.
    const isCurrent = () => this.handles.get(id) === handle;
    // Added here, not saved on the record, so every kind of transfer sends it, resumed ones too.
    const request = { ...active, headers: withDefaultUserAgent(active.headers) };
    handle = this.executor.createTask(request, (bytesDownloaded, totalBytes) => {
      if (!isCurrent()) return;
      const latest = this.store.get(id);
      if (latest) this.update(id, { bytesDownloaded, totalBytes: totalBytes ?? latest.totalBytes });
    });
    this.handles.set(id, handle);

    try {
      const result = await handle.start();
      if (!isCurrent()) return;
      const finalPath = this.executor.createFinalPath(id, active.streamType);
      await this.executor.moveToFinal(tempPath, finalPath);
      // Missing subtitles should not fail a finished video.
      const subtitles = (await this.executor.saveSubtitles?.(id, active.subtitles).catch(() => [])) ?? [];
      const saved = this.update(id, {
        status: 'completed',
        localPath: finalPath,
        tempPath: null,
        bytesDownloaded: result.bytesDownloaded,
        totalBytes: result.totalBytes ?? result.bytesDownloaded,
        subtitles,
        error: null,
      });
      if (!saved) {
        // Deleted while the finished file was being moved.
        await this.executor.deleteSafely(finalPath);
        for (const track of subtitles) await this.executor.deleteSafely(track.url);
      }
    } catch (err) {
      if (!isCurrent()) return;
      if (await this.refreshAndRestart(id, err, isCurrent)) return;
      if (!isCurrent()) return;
      if (await this.changeProvider(id, err, isCurrent)) return;
      if (!isCurrent()) return;
      this.update(id, { status: 'failed', error: err instanceof Error ? err.message : String(err) });
    } finally {
      if (isCurrent()) {
        this.handles.delete(id);
        this.fill();
      }
    }
  }

  /** DL-4 / T4.4: resolves an expired link again, once per start. Finished parts are kept. */
  private async refreshAndRestart(id: string, err: unknown, isCurrent: () => boolean): Promise<boolean> {
    const record = this.store.get(id);
    if (!record || record.refreshAttempted || !this.refreshSource || !isExpiredLinkError(err)) return false;
    this.update(id, { refreshAttempted: true });
    const refreshed = await this.refreshSource(record).catch(() => null);
    if (!refreshed || !isCurrent()) return false;
    this.handles.delete(id);
    this.update(id, {
      url: refreshed.url,
      headers: refreshed.headers,
      subtitles: refreshed.subtitles.length > 0 ? refreshed.subtitles : record.subtitles,
      status: 'queued',
    });
    await this.startInternal(id);
    return true;
  }

  /** Starts the download over from another provider when this one cannot serve it. */
  private async changeProvider(id: string, err: unknown, isCurrent: () => boolean): Promise<boolean> {
    const record = this.store.get(id);
    if (!record || !this.findAlternative || !shouldChangeProvider(err, record.bytesDownloaded)) return false;
    const tried = this.triedProviders.get(id) ?? new Set<string>();
    this.triedProviders.set(id, tried.add(record.provider));
    const next = await this.findAlternative(record, [...tried]).catch(() => null);
    if (!next || tried.has(next.provider) || !isCurrent()) return false;
    this.handles.delete(id);
    // Another provider's file cannot continue this one, so the partial file goes.
    const removed = this.executor.deleteSafely(record.tempPath);
    this.stopping.set(id, removed);
    const switched = this.update(id, {
      origin: next.origin,
      pluginId: next.pluginId,
      providerId: next.providerId ?? null,
      provider: next.provider,
      url: next.url,
      streamType: next.type,
      headers: next.headers,
      quality: next.quality ?? null,
      sourceTitle: next.title ?? null,
      subtitles: next.subtitles.length > 0 ? next.subtitles : record.subtitles,
      tempPath: null,
      bytesDownloaded: 0,
      totalBytes: next.sizeBytes ?? null,
      refreshAttempted: false,
      status: 'queued',
    });
    if (switched) this.onProviderChange?.(switched, record.provider);
    await removed;
    if (this.stopping.get(id) === removed) this.stopping.delete(id);
    await this.startInternal(id);
    return true;
  }
}
