import { eq } from 'drizzle-orm';

import { addListItem, getListItems, getLists, removeListItem } from '../library/lists.repository.ts';
import { isCompleted, saveWatchProgress, tmdbMediaKey, type WatchProgress } from '../library/watch-progress.repository.ts';
import { lists, listItems, watchProgress } from '../library/schema.ts';
import type { MediaType } from '../metadata/catalog.types.ts';
import type { PluginDrizzleDb } from '../plugins/database.ts';
import { isResumableProgress, resumeKeyFromRemotePlayback } from './media-ids.ts';
import type { SettingStore } from './settings.ts';
import { SyncApiError } from './trakt-client.ts';
import type { RemotePlaybackItem } from './types.ts';

/** The list that mirrors the account's Plan to Watch. */
export const SIMKL_LIST_ID = 'simkl-plantowatch';

const KEY_ACTIVITIES = 'sync:simkl:activities';
const KEY_OUTBOX = 'sync:simkl:outbox';
/** Resume keys of watched items read back from the account. Only these can be removed by a sync. */
const KEY_SYNCED = 'sync:simkl:synced';
/** Set once the history from before sign-in has been queued for upload. */
const KEY_UPLOADED = 'sync:simkl:uploaded';
const UPLOAD_BATCH = 100;
const TYPES = ['shows', 'movies', 'anime'] as const;
/** Simkl allows one write a second. */
const WRITE_GAP_MS = 1100;

/** An authenticated call to Simkl, answering with the parsed body. */
export type SimklApi = <T>(
  method: 'GET' | 'POST',
  path: string,
  query?: Record<string, string>,
  body?: unknown,
) => Promise<T>;

export type PosterLookup = (mediaType: MediaType, titleId: number) => Promise<string | null>;

type Domain = Record<string, string | null | undefined>;
type Activities = { all?: string | null; tv_shows?: Domain; movies?: Domain; anime?: Domain };

type Media = { title?: string; ids?: { tmdb?: string | number } };
type Episode = { number?: number; watched_at?: string | null; tvdb?: { season?: number; episode?: number } };
type Entry = {
  status?: string;
  last_watched_at?: string | null;
  watched_episodes_count?: number;
  anime_type?: string | null;
  movie?: Media;
  show?: Media;
  seasons?: { number?: number; episodes?: Episode[] }[];
};
type AllItems = Partial<Record<(typeof TYPES)[number], Entry[]>> | null;

const HISTORY_QUERY = {
  extended: 'full_anime_seasons',
  episode_watched_at: 'yes',
  episode_tvdb_id: 'yes',
  include_all_episodes: 'yes',
};

function parseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function tmdbIdOf(media: Media | undefined): number | null {
  const id = Number(media?.ids?.tmdb);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** An entry as the app's media type and TMDB id, or null when it cannot be matched. */
function identify(entry: Entry): { mediaType: MediaType; titleId: number; title: string } | null {
  const media = entry.movie ?? entry.show;
  const titleId = tmdbIdOf(media);
  if (!titleId) return null;
  const mediaType: MediaType = entry.movie || entry.anime_type === 'movie' ? 'movie' : 'tv';
  return { mediaType, titleId, title: media!.title ?? '' };
}

const changed = (before: Activities, after: Activities, keys: string[]) =>
  (['tv_shows', 'movies', 'anime'] as const).some((domain) =>
    keys.some((key) => before[domain]?.[key] !== after[domain]?.[key]),
  );

/**
 * Saves rows from the account, leaving alone anything watched here since.
 * A resume position this device holds for a replaced row is cleared, as it is out of date.
 */
function mergeRows(db: PluginDrizzleDb, rows: WatchProgress[], clearResume: (resumeKey: string) => void): number {
  const existing = new Map(db.select().from(watchProgress).all().map((row) => [row.resumeKey, row]));
  let saved = 0;
  db.transaction(() => {
    for (const row of rows) {
      const local = existing.get(row.resumeKey);
      if (local && local.updatedAt >= row.updatedAt) continue;
      saveWatchProgress(db, { ...row, posterUrl: row.posterUrl ?? local?.posterUrl ?? null });
      if (local) clearResume(row.resumeKey);
      saved += 1;
    }
  });
  return saved;
}

/** The watched movie, episodes and show mark that one entry of the account stands for. */
function rowsOf(entry: Entry): WatchProgress[] {
  const id = identify(entry);
  if (!id) return [];
  const mediaKey = `tmdb:${id.mediaType}:${id.titleId}`;
  const row = (resumeKey: string, episodeLine: string | null, at: number): WatchProgress => ({
    resumeKey,
    mediaKey,
    title: id.title,
    posterUrl: null,
    episodeLine,
    pluginId: null,
    pageUrl: null,
    position: 1,
    duration: 1,
    updatedAt: at,
  });
  const lastWatched = Date.parse(entry.last_watched_at ?? '') || 1;

  if (id.mediaType === 'movie') return entry.status === 'completed' ? [row(mediaKey, null, lastWatched)] : [];
  const rows: WatchProgress[] = [];
  for (const season of entry.seasons ?? []) {
    for (const episode of season.episodes ?? []) {
      const at = Date.parse(episode.watched_at ?? '');
      // Anime is numbered as on AniDB, and carries the numbering our keys use alongside.
      const s = episode.tvdb?.season ?? season.number;
      const e = episode.tvdb?.episode ?? episode.number;
      if (!at || s === undefined || e === undefined) continue;
      rows.push(row(`${mediaKey}:s${s}e${e}`, `S${s} E${e}`, at));
    }
  }
  // Newer than every episode, so the show reads as watched.
  if (entry.status === 'completed') rows.push(row(mediaKey, null, lastWatched + 1));
  return rows;
}

const entriesOf = (response: AllItems) => TYPES.flatMap((type) => response?.[type] ?? []);

/**
 * Items of one title that the account had and no longer does. An entry whose episode count
 * does not match the episodes it lists is incomplete, and removes no episode.
 */
function goneFrom(entry: Entry, rows: WatchProgress[], synced: Set<string>): string[] {
  const id = identify(entry);
  if (!id) return [];
  const mediaKey = `tmdb:${id.mediaType}:${id.titleId}`;
  const present = new Set(rows.map((row) => row.resumeKey));
  const complete = id.mediaType === 'movie' || entry.watched_episodes_count === rows.filter((r) => r.resumeKey !== mediaKey).length;
  return [...synced].filter(
    (key) => tmdbMediaKey(key) === mediaKey && !present.has(key) && (key === mediaKey || complete),
  );
}

/** Takes the watched mark off items removed on the account. Anything only part watched is kept. */
function unwatch(db: PluginDrizzleDb, synced: Set<string>, keys: string[]): number {
  let removed = 0;
  for (const key of keys) {
    synced.delete(key);
    const row = db.select().from(watchProgress).where(eq(watchProgress.resumeKey, key)).get();
    if (!row || !isCompleted(row)) continue;
    db.delete(watchProgress).where(eq(watchProgress.resumeKey, key)).run();
    removed += 1;
  }
  return removed;
}

const readSynced = (store: SettingStore) => new Set(parseJson<string[]>(store.getSetting(KEY_SYNCED), []));
const writeSynced = (store: SettingStore, synced: Set<string>) =>
  store.setSetting(KEY_SYNCED, JSON.stringify([...synced]));

/**
 * Queues the watched items the account does not have, such as those from before sign-in.
 * It only adds. Titles without a TMDB id cannot be matched and stay on this device.
 */
function queueHistoryUpload(db: PluginDrizzleDb, store: SettingStore, synced: Set<string>): void {
  type Show = { ids: { tmdb: string }; status?: string; seasons: Map<number, object[]> };
  const movies: object[] = [];
  const shows = new Map<string, Show>();
  for (const row of db.select().from(watchProgress).all()) {
    if (!isCompleted(row) || synced.has(row.resumeKey)) continue;
    const match = /^tmdb:(movie|tv):(\d+)(?::s(\d+)e(\d+))?$/.exec(row.resumeKey);
    if (!match) continue;
    const [, type, tmdb, season, episode] = match;
    const watched_at = new Date(row.updatedAt).toISOString();
    if (type === 'movie') {
      movies.push({ ids: { tmdb }, watched_at });
      continue;
    }
    const show: Show = shows.get(tmdb!) ?? { ids: { tmdb: tmdb! }, seasons: new Map() };
    shows.set(tmdb!, show);
    if (season === undefined) show.status = 'completed';
    else {
      const episodes = show.seasons.get(Number(season)) ?? [];
      show.seasons.set(Number(season), [...episodes, { number: Number(episode), watched_at }]);
    }
  }

  const showBodies = [...shows.values()].map(({ seasons, ...show }) => ({
    ...show,
    // A show marked watched as a whole is sent without episodes, which marks all of them.
    ...(show.status ? {} : { seasons: [...seasons].map(([number, episodes]) => ({ number, episodes })) }),
  }));
  for (const [group, items] of [['movies', movies], ['shows', showBodies]] as const) {
    for (let i = 0; i < items.length; i += UPLOAD_BATCH) {
      queueSimklWrite(store, {
        key: `upload:${group}:${i}`,
        path: '/sync/history',
        body: { [group]: items.slice(i, i + UPLOAD_BATCH) },
      });
    }
  }
}

async function inBatches<T>(items: T[], run: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += 8) await Promise.all(items.slice(i, i + 8).map(run));
}

async function replaceWatchlist(db: PluginDrizzleDb, entries: Entry[], posterOf: PosterLookup): Promise<void> {
  getLists(db);
  db.insert(lists)
    .values({ id: SIMKL_LIST_ID, name: 'Simkl: Plan to Watch', createdAt: 1 })
    .onConflictDoNothing()
    .run();

  const wanted = new Map<string, NonNullable<ReturnType<typeof identify>>>(
    entries.flatMap((entry) => {
      const id = identify(entry);
      return id ? [[`${id.mediaType}:${id.titleId}`, id] as const] : [];
    }),
  );
  const held = new Set<string>();
  for (const item of getListItems(db, SIMKL_LIST_ID)) {
    const key = `${item.mediaType}:${item.titleId}`;
    if (wanted.has(key)) held.add(key);
    else removeListItem(db, SIMKL_LIST_ID, item);
  }
  await inBatches(
    [...wanted].filter(([key]) => !held.has(key)),
    async ([, id]) => {
      const posterPath = await posterOf(id.mediaType, id.titleId).catch(() => null);
      addListItem(db, SIMKL_LIST_ID, { ...id, posterPath });
    },
  );
}

/**
 * Brings the account's watched history and Plan to Watch onto this device, including what was
 * removed there. Asks what changed first, as Simkl requires. The first time, it also queues
 * the history the account is missing.
 */
export async function pullSimklLibrary(
  db: PluginDrizzleDb,
  store: SettingStore,
  api: SimklApi,
  posterOf: PosterLookup,
  clearResume: (resumeKey: string) => void,
): Promise<number> {
  const uploaded = store.getSetting(KEY_UPLOADED) === 'true';
  // Everything is read before the upload, so that only what is missing gets sent.
  const before = uploaded ? parseJson<Activities | null>(store.getSetting(KEY_ACTIVITIES), null) : null;
  const after = await api<Activities>('GET', '/sync/activities');
  if (before && before.all === after.all) return 0;

  const synced = readSynced(store);
  let count = 0;
  const take = (entries: Entry[]) => {
    const parsed = entries.map((entry) => ({ entry, rows: rowsOf(entry) }));
    count += unwatch(db, synced, parsed.flatMap(({ entry, rows }) => goneFrom(entry, rows, synced)));
    const rows = parsed.flatMap((p) => p.rows);
    for (const row of rows) synced.add(row.resumeKey);
    count += mergeRows(db, rows, clearResume);
  };

  if (!before?.all) {
    for (const type of TYPES) {
      take((await api<AllItems>('GET', `/sync/all-items/${type}`, HISTORY_QUERY))?.[type] ?? []);
    }
  } else {
    if (changed(before, after, ['all', 'watching', 'completed', 'hold', 'dropped'])) {
      take(entriesOf(await api<AllItems>('GET', '/sync/all-items', { ...HISTORY_QUERY, date_from: before.all })));
    }
    if (changed(before, after, ['removed_from_list'])) {
      // Changes never mention a removed title, so what is left is compared with what was there.
      const held: Entry[] = [];
      for (const type of TYPES) {
        held.push(...((await api<AllItems>('GET', `/sync/all-items/${type}`, { extended: 'ids_only' }))?.[type] ?? []));
      }
      const kept = new Set(
        held.flatMap((entry) => {
          const id = identify(entry);
          return id ? [`tmdb:${id.mediaType}:${id.titleId}`] : [];
        }),
      );
      // An answer with nothing in it is more likely a fault than an emptied account.
      if (kept.size > 0) {
        count += unwatch(db, synced, [...synced].filter((key) => !kept.has(tmdbMediaKey(key) ?? key)));
      }
    }
  }
  writeSynced(store, synced);

  if (!before || changed(before, after, ['plantowatch', 'removed_from_list'])) {
    const entries: Entry[] = [];
    for (const type of TYPES) {
      const response = await api<AllItems>('GET', `/sync/all-items/${type}/plantowatch`);
      entries.push(...(response?.[type] ?? []));
    }
    await replaceWatchlist(db, entries, posterOf);
  }

  if (!uploaded) {
    queueHistoryUpload(db, store, synced);
    store.setSetting(KEY_UPLOADED, 'true');
  }
  // Saved only once everything above arrived, so a failure is fetched again.
  store.setSetting(KEY_ACTIVITIES, JSON.stringify(after));
  return count;
}

/** Puts titles paused on another device into Continue Watching. */
export async function saveRemoteContinueWatching(
  db: PluginDrizzleDb,
  items: RemotePlaybackItem[],
  posterOf: PosterLookup,
  clearResume: (resumeKey: string) => void,
): Promise<number> {
  const rows: WatchProgress[] = [];
  await inBatches(items, async (item) => {
    const resumeKey = resumeKeyFromRemotePlayback(item);
    const at = Date.parse(item.pausedAt ?? '');
    if (!resumeKey || !at || !isResumableProgress(item.progress)) return;
    const mediaType: MediaType = item.kind === 'movie' ? 'movie' : 'tv';
    const mediaKey = `tmdb:${mediaType}:${item.tmdbId}`;
    const local = db.select().from(watchProgress).where(eq(watchProgress.resumeKey, resumeKey)).get();
    if (local && local.updatedAt >= at) return;
    const posterUrl = local?.posterUrl ?? (await posterOf(mediaType, item.tmdbId!).catch(() => null));
    rows.push({
      resumeKey,
      mediaKey,
      title: item.title ?? local?.title ?? '',
      // A path from TMDB is made a full address, as the rest of this table holds.
      posterUrl: posterUrl?.startsWith('/') ? `https://image.tmdb.org/t/p/w342${posterUrl}` : posterUrl,
      episodeLine: item.kind === 'episode' ? `S${item.season} E${item.episode}` : null,
      pluginId: null,
      pageUrl: null,
      // The account knows only how far through, so the row counts in percent until played here.
      position: item.progress,
      duration: 100,
      updatedAt: at,
    });
  });
  return mergeRows(db, rows, clearResume);
}

export type LocalChange =
  | { kind: 'watched'; mediaType: MediaType; titleId: number; watched: boolean }
  | { kind: 'watchlist'; mediaType: MediaType; titleId: number; member: boolean };

type Write = { key: string; path: string; body: unknown };

/** The request that tells Simkl of a change made here, or null when it should not be told. */
export function writeFor(db: PluginDrizzleDb, change: LocalChange, now = Date.now()): Write | null {
  const { kind, mediaType, titleId } = change;
  const group = mediaType === 'movie' ? 'movies' : 'shows';
  const ids = { tmdb: String(titleId) };
  const key = `${kind}:${mediaType}:${titleId}`;
  const body = (extra: object = {}) => ({ [group]: [{ ids, ...extra }] });

  if (change.kind === 'watched') {
    if (change.watched) {
      const extra = mediaType === 'movie' ? { watched_at: new Date(now).toISOString() } : { status: 'completed' };
      return { key, path: '/sync/history', body: body(extra) };
    }
    // For a show this takes every episode with it, so the app asks before unmarking one.
    return { key, path: '/sync/history/remove', body: body() };
  }

  if (change.member) return { key, path: '/sync/add-to-list', body: body({ to: 'plantowatch' }) };
  // Simkl's only way off a list also erases history, so a title with any is left on the account.
  const mediaKey = `tmdb:${mediaType}:${titleId}`;
  const watched = db.select().from(watchProgress).where(eq(watchProgress.mediaKey, mediaKey)).get();
  return watched ? null : { key, path: '/sync/history/remove', body: body() };
}

const readOutbox = (store: SettingStore) => parseJson<Write[]>(store.getSetting(KEY_OUTBOX), []);
const writeOutbox = (store: SettingStore, writes: Write[]) => store.setSetting(KEY_OUTBOX, JSON.stringify(writes));

/** Keeps a change until it has reached Simkl. The latest change to a title replaces earlier ones. */
export function queueSimklWrite(store: SettingStore, write: Write): void {
  writeOutbox(store, [...readOutbox(store).filter((w) => w.key !== write.key), write]);
}

/** Sends waiting changes in order, stopping at the first that may succeed later. */
export async function flushSimklWrites(
  store: SettingStore,
  api: SimklApi,
  wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
): Promise<void> {
  for (let next = readOutbox(store)[0], sent = 0; next; next = readOutbox(store)[0], sent++) {
    if (sent > 0) await wait(WRITE_GAP_MS);
    try {
      await api('POST', next.path, undefined, next.body);
    } catch (err) {
      // A request Simkl calls wrong would block the queue for good, so it is dropped.
      if (!(err instanceof SyncApiError && err.status === 400 && err.code !== 'RATE_LIMIT')) throw err;
    }
    const done = JSON.stringify(next);
    writeOutbox(store, readOutbox(store).filter((w) => JSON.stringify(w) !== done));
  }
}

/** Unmarks every episode of a show here, to match its removal from the account. */
export function unwatchShow(db: PluginDrizzleDb, store: SettingStore, mediaKey: string): void {
  const synced = readSynced(store);
  const rows = db.select().from(watchProgress).where(eq(watchProgress.mediaKey, mediaKey)).all();
  unwatch(db, synced, rows.map((row) => row.resumeKey));
  writeSynced(store, synced);
}

/** Removes what belongs to the account on sign-out. Watch history stays on the device. */
export function forgetSimklAccount(db: PluginDrizzleDb, store: SettingStore): void {
  store.setSetting(KEY_ACTIVITIES, '');
  store.setSetting(KEY_SYNCED, '');
  store.setSetting(KEY_UPLOADED, '');
  writeOutbox(store, []);
  db.delete(listItems).where(eq(listItems.listId, SIMKL_LIST_ID)).run();
  db.delete(lists).where(eq(lists.id, SIMKL_LIST_ID)).run();
}
