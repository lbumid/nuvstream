import { buildScrobbleMediaPayload } from './media-ids.ts';
import { SyncApiError } from './trakt-client.ts';
import type {
  DeviceCodeChallenge,
  DevicePollResult,
  HttpTransport,
  MediaIds,
  RemotePlaybackItem,
  ScrobbleAction,
  ServiceAuth,
  ServiceCredentials,
} from './types.ts';

const API_BASE = 'https://api.simkl.com';
const APP_NAME = 'nuvstream';
const SIMKL_SCOPE = 'media:read media:write';

function parseJson<T>(text: string): T | null {
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function formBody(fields: Record<string, string>): string {
  return new URLSearchParams(fields).toString();
}

function userAgent(appVersion: string): string {
  return `${APP_NAME}/${appVersion}`;
}

function apiUrl(path: string, clientId: string, appVersion: string): string {
  const qs = new URLSearchParams({
    client_id: clientId,
    'app-name': APP_NAME,
    'app-version': appVersion,
  });
  return `${API_BASE}${path}?${qs.toString()}`;
}

function apiHeaders(accessToken: string, appVersion: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'User-Agent': userAgent(appVersion),
    Authorization: `Bearer ${accessToken}`,
  };
}

type SimklTokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
  message?: string;
};

function toServiceAuth(data: SimklTokenResponse, fallbackUsername: string | null = null): ServiceAuth {
  if (!data.access_token) {
    throw new SyncApiError('Simkl returned no access token.', 500);
  }
  const expiresAt =
    typeof data.expires_in === 'number' && Number.isFinite(data.expires_in)
      ? Date.now() + data.expires_in * 1000
      : null;
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
    expiresAt,
    scope: data.scope ?? null,
    username: fallbackUsername,
  };
}

/** Starts Simkl AUTH V2 device/PIN sign-in (`POST /oauth2/device`). */
export async function requestSimklDeviceCode(
  transport: HttpTransport,
  credentials: ServiceCredentials,
  appVersion: string,
): Promise<DeviceCodeChallenge> {
  const fields: Record<string, string> = {
    client_id: credentials.clientId,
    scope: SIMKL_SCOPE,
  };
  if (credentials.clientSecret) {
    fields.client_secret = credentials.clientSecret;
  }

  const res = await transport({
    url: `${API_BASE}/oauth2/device`,
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': userAgent(appVersion),
    },
    body: formBody(fields),
  });
  const body = parseJson<{
    device_code?: string;
    user_code?: string;
    verification_uri?: string;
    verification_uri_complete?: string;
    expires_in?: number;
    interval?: number;
    error?: string;
    error_description?: string;
    message?: string;
  }>(res.bodyText);

  if (
    res.status < 200 ||
    res.status >= 300 ||
    !body?.device_code ||
    !body.user_code ||
    !(body.verification_uri_complete || body.verification_uri)
  ) {
    if (res.status === 401 || res.status === 412 || body?.error === 'invalid_client') {
      throw new SyncApiError(
        'Simkl rejected the Client ID. Make sure you registered an AUTH V2 app.',
        res.status,
        body?.error,
      );
    }
    throw new SyncApiError(
      body?.error_description || body?.message || `Could not start Simkl sign-in (HTTP ${res.status}).`,
      res.status,
      body?.error,
    );
  }

  return {
    service: 'simkl',
    deviceCode: body.device_code,
    userCode: body.user_code,
    verificationUrl: body.verification_uri_complete || body.verification_uri!,
    expiresAt: Date.now() + (body.expires_in ?? 900) * 1000,
    intervalSeconds: Math.max(2, body.interval ?? 5),
  };
}

/** Polls Simkl AUTH V2 token endpoint (`POST /oauth2/token`). */
export async function pollSimklDeviceToken(
  transport: HttpTransport,
  credentials: ServiceCredentials,
  challenge: DeviceCodeChallenge,
  appVersion: string,
): Promise<DevicePollResult> {
  const fields: Record<string, string> = {
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    client_id: credentials.clientId,
    device_code: challenge.deviceCode,
  };
  if (credentials.clientSecret) {
    fields.client_secret = credentials.clientSecret;
  }

  const res = await transport({
    url: `${API_BASE}/oauth2/token`,
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': userAgent(appVersion),
    },
    body: formBody(fields),
  });
  const body = parseJson<SimklTokenResponse>(res.bodyText);

  if (res.status === 200 && body?.access_token) {
    return { status: 'approved', auth: toServiceAuth(body) };
  }
  const err = body?.error;
  if (err === 'authorization_pending') return { status: 'pending' };
  if (err === 'slow_down' || res.status === 429) {
    return { status: 'slow_down', intervalSeconds: challenge.intervalSeconds + 5 };
  }
  if (err === 'expired_token') return { status: 'expired' };
  if (err === 'access_denied') return { status: 'denied' };
  if (err === 'invalid_client' || res.status === 401 || res.status === 412) {
    return {
      status: 'error',
      message: 'Simkl rejected the Client ID or Client Secret. Check your AUTH V2 app settings.',
    };
  }
  if (err === 'invalid_grant') {
    return { status: 'error', message: 'Simkl rejected the device code. Start again.' };
  }
  return {
    status: 'error',
    message: body?.error_description || body?.message || `Simkl answered with HTTP ${res.status}.`,
  };
}

export async function refreshSimklToken(
  transport: HttpTransport,
  credentials: ServiceCredentials,
  auth: ServiceAuth,
  appVersion: string,
): Promise<ServiceAuth> {
  if (!auth.refreshToken) {
    throw new SyncApiError('Simkl session expired. Please sign in again.', 401, 'invalid_grant');
  }
  const fields: Record<string, string> = {
    grant_type: 'refresh_token',
    client_id: credentials.clientId,
    refresh_token: auth.refreshToken,
  };
  if (credentials.clientSecret) {
    fields.client_secret = credentials.clientSecret;
  }

  const res = await transport({
    url: `${API_BASE}/oauth2/token`,
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': userAgent(appVersion),
    },
    body: formBody(fields),
  });
  const body = parseJson<SimklTokenResponse>(res.bodyText);

  if (res.status < 200 || res.status >= 300 || !body?.access_token) {
    throw new SyncApiError(
      body?.error_description || body?.message || `Could not refresh Simkl token (HTTP ${res.status}).`,
      res.status,
      body?.error,
    );
  }
  return toServiceAuth(body, auth.username);
}

export async function revokeSimklToken(
  transport: HttpTransport,
  credentials: ServiceCredentials,
  accessToken: string,
  appVersion: string,
): Promise<void> {
  const fields: Record<string, string> = {
    token: accessToken,
    client_id: credentials.clientId,
  };
  if (credentials.clientSecret) {
    fields.client_secret = credentials.clientSecret;
  }
  await transport({
    url: `${API_BASE}/oauth2/revoke`,
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': userAgent(appVersion),
    },
    body: formBody(fields),
  });
}

export async function fetchSimklProfile(
  transport: HttpTransport,
  credentials: ServiceCredentials,
  accessToken: string,
  appVersion: string,
): Promise<string | null> {
  const res = await transport({
    url: apiUrl('/users/settings', credentials.clientId, appVersion),
    method: 'GET',
    headers: apiHeaders(accessToken, appVersion),
  });
  if (res.status < 200 || res.status >= 300) return null;
  const body = parseJson<{ user?: { name?: string } }>(res.bodyText);
  return body?.user?.name || null;
}

export async function scrobbleSimkl(
  transport: HttpTransport,
  credentials: ServiceCredentials,
  accessToken: string,
  action: ScrobbleAction,
  media: MediaIds,
  progress: number,
  appVersion: string,
): Promise<void> {
  const res = await transport({
    url: apiUrl(`/scrobble/${action}`, credentials.clientId, appVersion),
    method: 'POST',
    headers: apiHeaders(accessToken, appVersion),
    body: JSON.stringify(buildScrobbleMediaPayload(media, progress)),
  });
  // 409 means Simkl already recorded this completed session within the last hour.
  if (res.status === 409) return;
  if (res.status < 200 || res.status >= 300) {
    const body = parseJson<{ error?: string; message?: string }>(res.bodyText);
    throw new SyncApiError(
      body?.message || `Simkl scrobble ${action} failed (HTTP ${res.status}).`,
      res.status,
      body?.error,
    );
  }
}

type SimklPlaybackRow = {
  id?: number;
  progress?: number;
  paused_at?: string;
  type?: 'movie' | 'episode';
  movie?: { title?: string; ids?: { tmdb?: number | string; imdb?: string } };
  show?: { title?: string; ids?: { tmdb?: number | string; imdb?: string } };
  anime?: { title?: string; ids?: { tmdb?: number | string; imdb?: string } };
  episode?: { season?: number; number?: number; tvdb_season?: number; tvdb_number?: number };
};

function asNumber(value: number | string | undefined): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

/** Anime rows are numbered as on AniDB; our resume keys follow the TVDB-style numbering. */
function episodeNumbering(row: SimklPlaybackRow): { season: number | null; episode: number | null } {
  const { season, number, tvdb_season: tvdbSeason, tvdb_number: tvdbNumber } = row.episode ?? {};
  if (
    row.anime &&
    !row.show &&
    Number.isInteger(tvdbSeason) &&
    Number.isInteger(tvdbNumber) &&
    tvdbSeason! >= 0 &&
    tvdbNumber! > 0
  ) {
    return { season: tvdbSeason!, episode: tvdbNumber! };
  }
  return {
    season: typeof season === 'number' ? season : null,
    episode: typeof number === 'number' ? number : null,
  };
}

export async function fetchSimklPlayback(
  transport: HttpTransport,
  credentials: ServiceCredentials,
  accessToken: string,
  appVersion: string,
): Promise<RemotePlaybackItem[]> {
  const res = await transport({
    url: apiUrl('/sync/playback', credentials.clientId, appVersion),
    method: 'GET',
    headers: apiHeaders(accessToken, appVersion),
  });
  if (res.status < 200 || res.status >= 300) {
    throw new SyncApiError(`Could not load Simkl playback progress (HTTP ${res.status}).`, res.status);
  }
  const rows = parseJson<SimklPlaybackRow[]>(res.bodyText);
  if (!Array.isArray(rows)) return [];

  const items: RemotePlaybackItem[] = [];
  for (const row of rows) {
    if (typeof row.progress !== 'number' || !Number.isFinite(row.progress)) continue;
    if (row.type === 'movie' && row.movie) {
      items.push({
        service: 'simkl',
        id: row.id ?? 0,
        kind: 'movie',
        progress: row.progress,
        pausedAt: row.paused_at ?? null,
        tmdbId: asNumber(row.movie.ids?.tmdb),
        imdbId: typeof row.movie.ids?.imdb === 'string' ? row.movie.ids.imdb : null,
        season: null,
        episode: null,
        title: row.movie.title ?? null,
      });
    } else if (row.type === 'episode' && (row.show || row.anime) && row.episode) {
      const parent = row.show ?? row.anime!;
      items.push({
        service: 'simkl',
        id: row.id ?? 0,
        kind: 'episode',
        progress: row.progress,
        pausedAt: row.paused_at ?? null,
        tmdbId: asNumber(parent.ids?.tmdb),
        imdbId: typeof parent.ids?.imdb === 'string' ? parent.ids.imdb : null,
        ...episodeNumbering(row),
        title: parent.title ?? null,
      });
    }
  }
  return items;
}

/** An authenticated Simkl call that answers with the parsed body, or throws. */
export async function simklRequest<T>(
  transport: HttpTransport,
  credentials: ServiceCredentials,
  accessToken: string,
  appVersion: string,
  method: 'GET' | 'POST',
  path: string,
  query: Record<string, string> = {},
  body?: unknown,
): Promise<T> {
  const extra = new URLSearchParams(query).toString();
  const res = await transport({
    url: `${apiUrl(path, credentials.clientId, appVersion)}${extra ? `&${extra}` : ''}`,
    method,
    headers: apiHeaders(accessToken, appVersion),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const parsed = parseJson<T & { error?: string; message?: string }>(res.bodyText);
  if (res.status < 200 || res.status >= 300) {
    throw new SyncApiError(
      parsed?.message || `Simkl answered with HTTP ${res.status}.`,
      res.status,
      parsed?.error,
    );
  }
  return parsed as T;
}
