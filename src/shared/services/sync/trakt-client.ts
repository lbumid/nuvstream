import { buildScrobbleMediaPayload } from './media-ids.ts';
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

const AUTH_BASE = 'https://auth.trakt.tv';
const API_BASE = 'https://api.trakt.tv';
const DEFAULT_REDIRECT_URI = 'urn:ietf:wg:oauth:2.0:oob';

export class SyncApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'SyncApiError';
    this.status = status;
    this.code = code;
  }
}

function parseJson<T>(text: string): T | null {
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function apiHeaders(clientId: string, accessToken?: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'trakt-api-version': '2',
    'trakt-api-key': clientId,
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
  };
}

type TraktTokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  created_at?: number;
  scope?: string;
  error?: string;
  error_description?: string;
};

function toServiceAuth(data: TraktTokenResponse, fallbackUsername: string | null = null): ServiceAuth {
  if (!data.access_token) {
    throw new SyncApiError('Trakt returned no access token.', 500);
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

export async function requestTraktDeviceCode(
  transport: HttpTransport,
  credentials: ServiceCredentials,
): Promise<DeviceCodeChallenge> {
  const res = await transport({
    url: `${AUTH_BASE}/oauth/device/code`,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: credentials.clientId }),
  });
  const body = parseJson<{
    device_code?: string;
    user_code?: string;
    verification_url?: string;
    expires_in?: number;
    interval?: number;
    error_description?: string;
  }>(res.bodyText);

  if (res.status < 200 || res.status >= 300 || !body?.device_code || !body.user_code || !body.verification_url) {
    if (res.status === 401 || res.status === 403 || res.status === 412) {
      throw new SyncApiError('Trakt rejected the Client ID. Check your Trakt API app settings.', res.status);
    }
    throw new SyncApiError(
      body?.error_description || `Could not start Trakt sign-in (HTTP ${res.status}).`,
      res.status,
    );
  }

  return {
    service: 'trakt',
    deviceCode: body.device_code,
    userCode: body.user_code,
    verificationUrl: body.verification_url,
    expiresAt: Date.now() + (body.expires_in ?? 600) * 1000,
    intervalSeconds: Math.max(2, body.interval ?? 5),
  };
}

export async function pollTraktDeviceToken(
  transport: HttpTransport,
  credentials: ServiceCredentials,
  challenge: DeviceCodeChallenge,
): Promise<DevicePollResult> {
  const payload: Record<string, string> = {
    code: challenge.deviceCode,
    client_id: credentials.clientId,
  };
  if (credentials.clientSecret) {
    payload.client_secret = credentials.clientSecret;
  }

  const res = await transport({
    url: `${AUTH_BASE}/oauth/device/token`,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = parseJson<TraktTokenResponse>(res.bodyText);

  if (res.status === 200 && body?.access_token) {
    return { status: 'approved', auth: toServiceAuth(body) };
  }
  if (res.status === 400) {
    if (body?.error === 'expired_token') return { status: 'expired' };
    if (body?.error === 'access_denied') return { status: 'denied' };
    if (body?.error === 'slow_down') {
      return { status: 'slow_down', intervalSeconds: challenge.intervalSeconds + 5 };
    }
    if (body?.error === 'invalid_grant' || body?.error === 'invalid_client') {
      return {
        status: 'error',
        message: body.error_description || 'Trakt rejected the client credentials or device code.',
      };
    }
    return { status: 'pending' };
  }
  if (res.status === 404) return { status: 'error', message: 'Invalid Trakt device code. Start again.' };
  if (res.status === 409) return { status: 'error', message: 'This code was already used. Start again.' };
  if (res.status === 410) return { status: 'expired' };
  if (res.status === 418) return { status: 'denied' };
  if (res.status === 429) return { status: 'slow_down', intervalSeconds: challenge.intervalSeconds + 5 };
  if (res.status === 401 || res.status === 403) {
    return {
      status: 'error',
      message: 'Trakt rejected the Client ID or Client Secret. Check your API app settings.',
    };
  }
  return { status: 'error', message: body?.error_description || `Trakt answered with HTTP ${res.status}.` };
}

export async function refreshTraktToken(
  transport: HttpTransport,
  credentials: ServiceCredentials,
  auth: ServiceAuth,
): Promise<ServiceAuth> {
  if (!auth.refreshToken) {
    throw new SyncApiError('Trakt session expired. Please sign in again.', 401, 'invalid_grant');
  }
  const payload: Record<string, string> = {
    refresh_token: auth.refreshToken,
    client_id: credentials.clientId,
    redirect_uri: DEFAULT_REDIRECT_URI,
    grant_type: 'refresh_token',
  };
  if (credentials.clientSecret) {
    payload.client_secret = credentials.clientSecret;
  }

  const res = await transport({
    url: `${AUTH_BASE}/oauth/token`,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = parseJson<TraktTokenResponse>(res.bodyText);

  if (res.status < 200 || res.status >= 300 || !body?.access_token) {
    throw new SyncApiError(
      body?.error_description || `Could not refresh Trakt token (HTTP ${res.status}).`,
      res.status,
      body?.error,
    );
  }
  // Trakt refresh tokens are single-use: always keep the new pair returned here.
  return toServiceAuth(body, auth.username);
}

export async function revokeTraktToken(
  transport: HttpTransport,
  credentials: ServiceCredentials,
  accessToken: string,
): Promise<void> {
  const payload: Record<string, string> = {
    token: accessToken,
    client_id: credentials.clientId,
  };
  if (credentials.clientSecret) {
    payload.client_secret = credentials.clientSecret;
  }
  await transport({
    url: `${AUTH_BASE}/oauth/revoke`,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function fetchTraktProfile(
  transport: HttpTransport,
  credentials: ServiceCredentials,
  accessToken: string,
): Promise<string | null> {
  const res = await transport({
    url: `${API_BASE}/users/me`,
    method: 'GET',
    headers: apiHeaders(credentials.clientId, accessToken),
  });
  if (res.status < 200 || res.status >= 300) return null;
  const body = parseJson<{ username?: string; name?: string; ids?: { slug?: string } }>(res.bodyText);
  return body?.username || body?.ids?.slug || body?.name || null;
}

export async function scrobbleTrakt(
  transport: HttpTransport,
  credentials: ServiceCredentials,
  accessToken: string,
  action: ScrobbleAction,
  media: MediaIds,
  progress: number,
  appVersion: string,
): Promise<void> {
  const payload = {
    ...buildScrobbleMediaPayload(media, progress),
    app_version: appVersion,
  };
  const res = await transport({
    url: `${API_BASE}/scrobble/${action}`,
    method: 'POST',
    headers: apiHeaders(credentials.clientId, accessToken),
    body: JSON.stringify(payload),
  });
  // 409 means Trakt already recorded a duplicate scrobble recently; treat as non-fatal.
  if (res.status === 409) return;
  if (res.status < 200 || res.status >= 300) {
    throw new SyncApiError(`Trakt scrobble ${action} failed (HTTP ${res.status}).`, res.status);
  }
}

type TraktPlaybackRow = {
  id?: number;
  progress?: number;
  paused_at?: string;
  type?: 'movie' | 'episode';
  movie?: { title?: string; ids?: { tmdb?: number; imdb?: string } };
  show?: { title?: string; ids?: { tmdb?: number; imdb?: string } };
  episode?: { season?: number; number?: number };
};

export async function fetchTraktPlayback(
  transport: HttpTransport,
  credentials: ServiceCredentials,
  accessToken: string,
): Promise<RemotePlaybackItem[]> {
  const res = await transport({
    url: `${API_BASE}/sync/playback`,
    method: 'GET',
    headers: apiHeaders(credentials.clientId, accessToken),
  });
  if (res.status < 200 || res.status >= 300) {
    throw new SyncApiError(`Could not load Trakt playback progress (HTTP ${res.status}).`, res.status);
  }
  const rows = parseJson<TraktPlaybackRow[]>(res.bodyText);
  if (!Array.isArray(rows)) return [];

  const items: RemotePlaybackItem[] = [];
  for (const row of rows) {
    if (typeof row.progress !== 'number' || !Number.isFinite(row.progress)) continue;
    if (row.type === 'movie' && row.movie) {
      items.push({
        service: 'trakt',
        id: row.id ?? 0,
        kind: 'movie',
        progress: row.progress,
        pausedAt: row.paused_at ?? null,
        tmdbId: typeof row.movie.ids?.tmdb === 'number' ? row.movie.ids.tmdb : null,
        imdbId: typeof row.movie.ids?.imdb === 'string' ? row.movie.ids.imdb : null,
        season: null,
        episode: null,
        title: row.movie.title ?? null,
      });
    } else if (row.type === 'episode' && row.show && row.episode) {
      items.push({
        service: 'trakt',
        id: row.id ?? 0,
        kind: 'episode',
        progress: row.progress,
        pausedAt: row.paused_at ?? null,
        tmdbId: typeof row.show.ids?.tmdb === 'number' ? row.show.ids.tmdb : null,
        imdbId: typeof row.show.ids?.imdb === 'string' ? row.show.ids.imdb : null,
        season: typeof row.episode.season === 'number' ? row.episode.season : null,
        episode: typeof row.episode.number === 'number' ? row.episode.number : null,
        title: row.show.title ?? null,
      });
    }
  }
  return items;
}
