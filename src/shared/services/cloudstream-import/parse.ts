// Reads a CloudStream backup (CS3_Backup_*.txt). The file is untrusted: every field is checked,
// and a broken entry is counted and left out.
import { normalizeCloudstreamType } from '../matching/matcher.ts';
import type { TmdbMediaType } from '../metadata/types.ts';

export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

export type BackupTitle = {
  /** CloudStream's id, a hash of the page's address. */
  id: number;
  name: string;
  type: TmdbMediaType | null;
  year: number | null;
  imdbId: string | null;
  tmdbId: number | null;
  favorite: boolean;
  /** The list a bookmark's watch state goes to. */
  list: string | null;
};

export type BackupProgress = {
  titleId: number;
  /** Both null for a movie. */
  season: number | null;
  episode: number | null;
  /** Seconds. */
  position: number;
  duration: number;
  /** Null when the backup does not say when this was watched. */
  updatedAt: number | null;
};

export type Backup = {
  repositories: { name: string; url: string }[];
  titles: BackupTitle[];
  progress: BackupProgress[];
  skipped: number;
  accounts: number;
};

/** A refusal. Its message never quotes the file. */
export class BackupError extends Error {}

/** CloudStream's WatchType ids. 5 is "none". */
const WATCH_LISTS = ['Watching', 'Completed', 'On hold', 'Dropped', 'Plan to watch'];

const ACCOUNT_KEY =
  /^(\d+)\/(result_favorites_state_data|result_watch_state_data|result_watch_state|video_pos_dur|result_resume_watching_2)\/(-?\d+)$/;
const HEADER_KEY = /^(BACKUP_)?download_header_cache\/(-?\d+)$/;

type Json = Record<string, unknown>;
type Account = Record<string, Map<number, string>>;

const isObject = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 300) : '');
const integer = (value: unknown) => (Number.isSafeInteger(value) ? (value as number) : null);

/** Values are themselves JSON text. */
function decode(value: unknown): unknown {
  if (typeof value !== 'string') return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

/** CloudStream keeps IMDb and TMDB ids as JSON text under its "simkl" sync id. */
function savedIds(syncData: unknown): { imdbId: string | null; tmdbId: number | null } {
  const ids = decode(isObject(syncData) ? syncData.simkl : undefined);
  const found = new Map(isObject(ids) ? Object.entries(ids).map(([k, v]) => [k.toLowerCase(), text(v)]) : []);
  const imdb = found.get('imdb') ?? '';
  const tmdb = found.get('tmdb') ?? '';
  return { imdbId: /^tt\d+$/.test(imdb) ? imdb : null, tmdbId: /^[1-9]\d{0,9}$/.test(tmdb) ? Number(tmdb) : null };
}

/**
 * CloudStream builds an episode's id from its show's id:
 * series: show + season * 100000 + episode + 1
 * anime:  show + dub (-1, 0 or 1) * 1000000 + season * 10000 + episode
 * Episodes without a season cannot be told apart, so they give nothing.
 */
export function decodeEpisodeId(episodeId: number, showId: number, anime: boolean) {
  const diff = (episodeId - showId) | 0;
  const asSeries = () => {
    const season = Math.floor(diff / 100_000);
    const episode = (diff % 100_000) - 1;
    return season >= 1 && season <= 99 && episode >= 1 && episode <= 9998 ? { season, episode } : null;
  };
  const asAnime = () => {
    const dub = Math.floor((diff + 100_000) / 1_000_000);
    const rest = diff - dub * 1_000_000;
    const season = Math.floor(rest / 10_000);
    const episode = rest % 10_000;
    return dub >= -1 && dub <= 1 && season >= 1 && season <= 9 && episode >= 1 ? { season, episode } : null;
  };
  return anime ? (asAnime() ?? asSeries()) : (asSeries() ?? asAnime());
}

export function parseBackup(content: string): Backup {
  if (content.length > MAX_BACKUP_BYTES) throw new BackupError('This file is too large to be a CloudStream backup.');
  let root: unknown;
  try {
    root = JSON.parse(content.replace(/^\uFEFF/, ''));
  } catch {
    throw new BackupError('This file is damaged or is not a CloudStream backup.');
  }
  const datastore = isObject(root) ? root.datastore : undefined;
  const strings = isObject(datastore) ? datastore._String : undefined;
  if (!isObject(root) || !isObject(root.settings) || !isObject(strings)) {
    throw new BackupError('This file is not a CloudStream backup.');
  }

  let skipped = 0;
  const repositories = new Map<string, string>();
  if ('REPOSITORIES_KEY' in strings) {
    const saved = decode(strings.REPOSITORIES_KEY);
    if (!Array.isArray(saved)) skipped++;
    for (const entry of Array.isArray(saved) ? saved : []) {
      const url = isObject(entry) && typeof entry.url === 'string' ? entry.url.trim() : '';
      if (/^https?:\/\/[^\s]+$/i.test(url) && url.length <= 2000) repositories.set(url, text((entry as Json).name));
      else skipped++;
    }
  }

  const accounts = new Map<string, Account>();
  const headers = new Map<number, Json>();
  for (const [key, value] of Object.entries(strings)) {
    const header = HEADER_KEY.exec(key);
    const found = ACCOUNT_KEY.exec(key);
    if (header) {
      const data = decode(value);
      const id = Number(header[2]);
      if (!isObject(data)) skipped++;
      // The live copy wins over CloudStream's own backup copy.
      else if (!header[1] || !headers.has(id)) headers.set(id, data);
    } else if (found) {
      const [, number, folder, id] = found;
      const account = accounts.get(number!) ?? {};
      accounts.set(number!, account);
      (account[folder!] ??= new Map()).set(Number(id), value as string);
    }
  }

  // The account with the most data is imported.
  const size = (account: Account) => Object.values(account).reduce((sum, entries) => sum + entries.size, 0);
  const account = [...accounts.values()].sort((a, b) => size(b) - size(a))[0] ?? {};

  const titles = new Map<number, BackupTitle>();
  /** Fills in a title from one saved entry. False when it has no name. */
  const addTitle = (id: number, data: unknown): BackupTitle | null => {
    const name = isObject(data) ? text(data.name) : '';
    if (!isObject(data) || !name) return null;
    const ids = savedIds(data.syncData);
    const year = integer(data.year);
    const title = titles.get(id) ?? {
      id, name, type: null, year: null, imdbId: null, tmdbId: null, favorite: false, list: null,
    };
    title.type ??= normalizeType(data.type);
    title.year ??= year && year > 1800 && year < 3000 ? year : null;
    title.imdbId ??= ids.imdbId;
    title.tmdbId ??= ids.tmdbId;
    titles.set(id, title);
    return title;
  };

  for (const [id, value] of account.result_favorites_state_data ?? []) {
    const title = addTitle(id, decode(value));
    if (title) title.favorite = true;
    else skipped++;
  }
  for (const [id, value] of account.result_watch_state ?? []) {
    const state = integer(decode(value));
    if (state === 5) continue;
    const list = WATCH_LISTS[state ?? -1];
    const title = list ? addTitle(id, decode(account.result_watch_state_data?.get(id))) : null;
    if (title) title.list = list!;
    else skipped++;
  }

  // Which episode was watched last, and when. This is the only time the backup keeps.
  const resumes: { titleId: number; episodeId: number; season: number | null; episode: number | null; time: number | null }[] = [];
  for (const [titleId, value] of account.result_resume_watching_2 ?? []) {
    const data = decode(value);
    if (!isObject(data)) {
      skipped++;
      continue;
    }
    const time = integer(data.updateTime);
    resumes.push({
      titleId,
      episodeId: integer(data.episodeId) ?? titleId,
      season: integer(data.season),
      episode: integer(data.episode),
      time: time && time > 0 ? time : null,
    });
  }

  const positions = new Map<number, { position: number; duration: number }>();
  for (const [id, value] of account.video_pos_dur ?? []) {
    const data = decode(value);
    const position = isObject(data) ? integer(data.position) : null;
    const duration = isObject(data) ? integer(data.duration) : null;
    if (position === null || duration === null || position < 0 || duration < 1000) skipped++;
    else positions.set(id, { position: Math.floor(Math.min(position, duration) / 1000), duration: Math.floor(duration / 1000) });
  }

  // Shows and movies the positions can belong to.
  const owners = new Map<number, BackupTitle>(titles);
  for (const [id, data] of headers) {
    const title = addTitle(id, data);
    if (title) owners.set(id, title);
  }

  const progress: BackupProgress[] = [];
  for (const [id, saved] of positions) {
    const resume = resumes.find((r) => r.episodeId === id && owners.has(r.titleId));
    let found: Omit<BackupProgress, 'position' | 'duration'> | null = null;
    if (owners.get(id)?.type === 'movie') {
      found = { titleId: id, season: null, episode: null, updatedAt: resume?.time ?? null };
    } else if (resume?.season && resume.season > 0 && resume.episode && resume.episode > 0) {
      found = { titleId: resume.titleId, season: resume.season, episode: resume.episode, updatedAt: resume.time };
    } else {
      // Only when exactly one show can own this id.
      const matches = [...owners.values()].flatMap((title) => {
        const decoded = title.type === 'tv' ? decodeEpisodeId(id, title.id, isAnime(headers.get(title.id))) : null;
        return decoded ? [{ titleId: title.id, ...decoded, updatedAt: resume?.time ?? null }] : [];
      });
      found = matches.length === 1 ? matches[0]! : null;
    }
    if (found) progress.push({ ...found, ...saved });
    else skipped++;
  }

  const used = new Set(progress.map((p) => p.titleId));
  return {
    repositories: [...repositories].map(([url, name]) => ({ name, url })),
    titles: [...titles.values()].filter((t) => t.favorite || t.list || used.has(t.id)),
    progress,
    skipped,
    accounts: accounts.size,
  };
}

function normalizeType(raw: unknown): TmdbMediaType | null {
  return raw === 'AsianDrama' ? 'tv' : normalizeCloudstreamType(typeof raw === 'string' ? raw : null);
}

const isAnime = (header: Json | undefined) => header?.type === 'Anime' || header?.type === 'OVA';
