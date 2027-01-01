import { desc, eq } from 'drizzle-orm';

import type { PluginDrizzleDb } from '../plugins/database.ts';
import { downloads } from '../plugins/schema.ts';
import type { MediaRef, StreamType, SubtitleTrack, SourceOrigin } from '../sources/types.ts';
import type { DownloadMeta, DownloadRecord, DownloadStatus } from './types.ts';

function decodeJson<T>(raw: string | null, fallback: T): T {
  try {
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function decodeHeaders(raw: string): Record<string, string> {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

function mapRow(row: typeof downloads.$inferSelect): DownloadRecord {
  return {
    id: row.id,
    title: row.title,
    origin: row.origin as SourceOrigin,
    pluginId: row.pluginId,
    providerId: row.providerId ?? null,
    provider: row.provider,
    url: row.url,
    streamType: row.streamType as StreamType,
    headers: decodeHeaders(row.headers),
    drm: row.drm,
    downloadable: row.downloadable,
    status: row.status as DownloadStatus,
    localPath: row.localPath ?? null,
    tempPath: row.tempPath ?? null,
    bytesDownloaded: row.bytesDownloaded,
    totalBytes: row.totalBytes ?? null,
    refreshAttempted: row.refreshAttempted,
    error: row.error ?? null,
    quality: row.quality ?? null,
    sourceTitle: row.sourceTitle ?? null,
    mediaRef: decodeJson<MediaRef | null>(row.mediaRef, null),
    meta: decodeJson<DownloadMeta | null>(row.meta, null),
    subtitles: decodeJson<SubtitleTrack[]>(row.subtitles, []),
    profileIds: decodeJson<string[]>(row.profileIds, []),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class DownloadStore {
  private readonly db: PluginDrizzleDb;

  constructor(db: PluginDrizzleDb) {
    this.db = db;
  }

  list(): DownloadRecord[] {
    return this.db.select().from(downloads).orderBy(desc(downloads.createdAt)).all().map(mapRow);
  }

  get(id: string): DownloadRecord | null {
    const row = this.db.select().from(downloads).where(eq(downloads.id, id)).get();
    return row ? mapRow(row) : null;
  }

  upsert(record: DownloadRecord): void {
    const values = {
      id: record.id,
      title: record.title,
      origin: record.origin,
      pluginId: record.pluginId,
      providerId: record.providerId ?? null,
      provider: record.provider,
      url: record.url,
      streamType: record.streamType,
      headers: JSON.stringify(record.headers),
      drm: record.drm,
      downloadable: record.downloadable,
      status: record.status,
      localPath: record.localPath,
      tempPath: record.tempPath,
      bytesDownloaded: record.bytesDownloaded,
      totalBytes: record.totalBytes,
      refreshAttempted: record.refreshAttempted,
      error: record.error,
      quality: record.quality,
      sourceTitle: record.sourceTitle,
      mediaRef: record.mediaRef ? JSON.stringify(record.mediaRef) : null,
      subtitles: JSON.stringify(record.subtitles),
      meta: record.meta ? JSON.stringify(record.meta) : null,
      profileIds: JSON.stringify(record.profileIds ?? []),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
    this.db
      .insert(downloads)
      .values(values)
      .onConflictDoUpdate({
        target: downloads.id,
        set: {
          title: values.title,
          origin: values.origin,
          pluginId: values.pluginId,
          providerId: values.providerId,
          provider: values.provider,
          streamType: values.streamType,
          quality: values.quality,
          sourceTitle: values.sourceTitle,
          url: values.url,
          headers: values.headers,
          status: values.status,
          localPath: values.localPath,
          tempPath: values.tempPath,
          bytesDownloaded: values.bytesDownloaded,
          totalBytes: values.totalBytes,
          refreshAttempted: values.refreshAttempted,
          error: values.error,
          subtitles: values.subtitles,
          profileIds: values.profileIds,
          updatedAt: values.updatedAt,
        },
      })
      .run();
  }

  delete(id: string): void {
    this.db.delete(downloads).where(eq(downloads.id, id)).run();
  }

  /** Pauses everything that was running when the app stopped, and returns those downloads' IDs. */
  recoverInterrupted(nowMs: number): string[] {
    const active = this.list().filter((d) => d.status === 'downloading' || d.status === 'queued');
    for (const row of active) {
      this.upsert({
        ...row,
        status: 'paused',
        error: 'Interrupted by app restart',
        updatedAt: nowMs,
      });
    }
    return active.map((d) => d.id);
  }
}
