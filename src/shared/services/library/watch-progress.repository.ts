import { desc, eq } from 'drizzle-orm';

import type { PluginDrizzleDb } from '../plugins/database.ts';
import { watchProgress } from './schema.ts';

export type WatchProgress = Omit<typeof watchProgress.$inferSelect, 'provider'> & { provider?: string | null };

/** From this far in, a movie or episode counts as watched. */
export const COMPLETED_AT = 0.9;

export const isCompleted = (p: Pick<WatchProgress, 'position' | 'duration'>) =>
  p.duration > 0 && p.position / p.duration >= COMPLETED_AT;

export const percentWatched = (p: Pick<WatchProgress, 'position' | 'duration'>) =>
  p.duration > 0 ? Math.min(100, Math.round((p.position / p.duration) * 100)) : 0;

/** The show or movie behind a resume key: "tmdb:tv:1:s2e3" belongs to "tmdb:tv:1". */
export function tmdbMediaKey(resumeKey: string): string | null {
  return /^tmdb:(movie|tv):\d+/.exec(resumeKey)?.[0] ?? null;
}

export function saveWatchProgress(db: PluginDrizzleDb, progress: WatchProgress): void {
  const { resumeKey, pluginId, pageUrl, provider = null, ...rest } = progress;
  const values = { ...rest, position: Math.floor(progress.position), duration: Math.floor(progress.duration) };
  // Playing a download does not know the extension's page, so that must not erase it.
  const page = pluginId && pageUrl ? { pluginId, pageUrl, provider } : {};
  db.insert(watchProgress)
    .values({ resumeKey, pluginId, pageUrl, provider, ...values })
    .onConflictDoUpdate({ target: watchProgress.resumeKey, set: { ...values, ...page } })
    .run();
}

/** One entry for each unfinished title, from whichever episode was watched last. */
export function listContinueWatching(db: PluginDrizzleDb, limit = 20): WatchProgress[] {
  const rows = db.select().from(watchProgress).orderBy(desc(watchProgress.updatedAt)).all();
  const latest = new Map<string, WatchProgress>();
  for (const row of rows) if (!latest.has(row.mediaKey)) latest.set(row.mediaKey, row);
  return [...latest.values()].filter((p) => !isCompleted(p)).slice(0, limit);
}

/** Progress of every episode of a title, newest first. */
export function listProgressFor(db: PluginDrizzleDb, mediaKey: string): WatchProgress[] {
  return db
    .select()
    .from(watchProgress)
    .where(eq(watchProgress.mediaKey, mediaKey))
    .orderBy(desc(watchProgress.updatedAt))
    .all();
}

/**
 * A movie or show marked as watched by hand is a finished entry under the title's own key.
 * A show's entry stands until an episode is played again.
 */
export function isTitleWatched(db: PluginDrizzleDb, mediaKey: string): boolean {
  const latest = listProgressFor(db, mediaKey)[0];
  return !!latest && latest.resumeKey === mediaKey && isCompleted(latest);
}

export function setTitleWatched(
  db: PluginDrizzleDb,
  title: Pick<WatchProgress, 'mediaKey' | 'title' | 'posterUrl'>,
  watched: boolean,
  now = Date.now(),
): void {
  if (!watched) {
    // Episodes keep their own positions.
    db.delete(watchProgress).where(eq(watchProgress.resumeKey, title.mediaKey)).run();
    return;
  }
  saveWatchProgress(db, {
    ...title,
    resumeKey: title.mediaKey,
    episodeLine: null,
    pluginId: null,
    pageUrl: null,
    position: 1,
    duration: 1,
    updatedAt: now,
  });
}
