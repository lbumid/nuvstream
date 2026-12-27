import { desc, eq } from 'drizzle-orm';

import type { PluginDrizzleDb } from '../plugins/database.ts';
import { downloads } from '../plugins/schema.ts';
import type { Origin } from '../plugins/types.ts';
import type { StreamType } from '../sources/types.ts';
import type { DownloadRecord, DownloadStatus } from './types.ts';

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
    origin: row.origin as Origin,
    pluginId: row.pluginId,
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
          url: values.url,
          headers: values.headers,
          status: values.status,
          localPath: values.localPath,
          tempPath: values.tempPath,
          bytesDownloaded: values.bytesDownloaded,
          totalBytes: values.totalBytes,
          refreshAttempted: values.refreshAttempted,
          error: values.error,
          updatedAt: values.updatedAt,
        },
      })
      .run();
  }

  delete(id: string): void {
    this.db.delete(downloads).where(eq(downloads.id, id)).run();
  }

  recoverInterrupted(nowMs: number): number {
    const active = this.list().filter((d) => d.status === 'downloading');
    for (const row of active) {
      this.upsert({
        ...row,
        status: 'paused',
        error: 'Interrupted by app restart',
        updatedAt: nowMs,
      });
    }
    return active.length;
  }
}
