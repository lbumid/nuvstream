import type { ServiceAuth, ServiceCredentials, ServiceSettings, SyncService, SyncedProgress } from './types.ts';

export type SettingStore = {
  getSetting(key: string): string | null;
  setSetting(key: string, value: string): void;
};

const KEY_LAST_SYNCED_AT = 'sync:last_synced_at';
const KEY_LAST_SYNC_COUNT = 'sync:last_sync_count';
const KEY_LAST_ERROR = 'sync:last_error';
const PROGRESS_PREFIX = 'sync_progress:';

/** Minimum gap between automatic playback-progress pulls on app start. */
export const AUTO_SYNC_INTERVAL_MS = 15 * 60 * 1000;

/** Refresh tokens this many ms before their recorded expiry time. */
export const TOKEN_REFRESH_SKEW_MS = 5 * 60 * 1000;

function keys(service: SyncService) {
  return {
    enabled: `sync:${service}:enabled`,
    clientId: `sync:${service}:client_id`,
    clientSecret: `sync:${service}:client_secret`,
    auth: `sync:${service}:auth`,
  };
}

function envCredentials(service: SyncService): { clientId: string; clientSecret: string } {
  if (service === 'trakt') {
    return {
      clientId: process.env.EXPO_PUBLIC_TRAKT_CLIENT_ID?.trim() ?? '',
      clientSecret: process.env.EXPO_PUBLIC_TRAKT_CLIENT_SECRET?.trim() ?? '',
    };
  }
  return {
    clientId: process.env.EXPO_PUBLIC_SIMKL_CLIENT_ID?.trim() ?? '',
    clientSecret: process.env.EXPO_PUBLIC_SIMKL_CLIENT_SECRET?.trim() ?? '',
  };
}

function parseAuth(raw: string | null): ServiceAuth | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAuth>;
    if (!parsed || typeof parsed.accessToken !== 'string' || !parsed.accessToken.trim()) return null;
    return {
      accessToken: parsed.accessToken,
      refreshToken: typeof parsed.refreshToken === 'string' && parsed.refreshToken ? parsed.refreshToken : null,
      expiresAt: typeof parsed.expiresAt === 'number' && Number.isFinite(parsed.expiresAt) ? parsed.expiresAt : null,
      scope: typeof parsed.scope === 'string' ? parsed.scope : null,
      username: typeof parsed.username === 'string' ? parsed.username : null,
    };
  } catch {
    return null;
  }
}

export function getServiceSettings(store: SettingStore, service: SyncService): ServiceSettings {
  const k = keys(service);
  const enabledRaw = store.getSetting(k.enabled);
  return {
    // Enabled by default once signed in unless explicitly turned off.
    enabled: enabledRaw !== 'false',
    clientId: store.getSetting(k.clientId)?.trim() ?? '',
    clientSecret: store.getSetting(k.clientSecret)?.trim() ?? '',
    auth: parseAuth(store.getSetting(k.auth)),
  };
}

export function saveServiceClient(
  store: SettingStore,
  service: SyncService,
  clientId: string,
  clientSecret: string,
): void {
  const k = keys(service);
  store.setSetting(k.clientId, clientId.trim());
  store.setSetting(k.clientSecret, clientSecret.trim());
}

export function setServiceEnabled(store: SettingStore, service: SyncService, enabled: boolean): void {
  store.setSetting(keys(service).enabled, enabled ? 'true' : 'false');
}

export function saveServiceAuth(store: SettingStore, service: SyncService, auth: ServiceAuth | null): void {
  store.setSetting(keys(service).auth, auth ? JSON.stringify(auth) : '');
}

/**
 * Resolves API client credentials, preferring values saved in Settings over
 * optional build-time EXPO_PUBLIC_* environment variables (matching TMDB setup).
 */
export function resolveServiceCredentials(store: SettingStore, service: SyncService): ServiceCredentials | null {
  const saved = getServiceSettings(store, service);
  if (saved.clientId) {
    return {
      clientId: saved.clientId,
      clientSecret: saved.clientSecret || null,
      fromEnv: false,
    };
  }
  const env = envCredentials(service);
  if (env.clientId) {
    return {
      clientId: env.clientId,
      clientSecret: env.clientSecret || null,
      fromEnv: true,
    };
  }
  return null;
}

export function isAuthExpiring(auth: ServiceAuth, nowMs = Date.now()): boolean {
  if (auth.expiresAt === null) return false;
  return nowMs + TOKEN_REFRESH_SKEW_MS >= auth.expiresAt;
}

export function getLastSyncInfo(store: SettingStore): {
  lastSyncedAt: number | null;
  lastSyncCount: number;
  lastError: string | null;
} {
  const rawAt = store.getSetting(KEY_LAST_SYNCED_AT);
  const rawCount = store.getSetting(KEY_LAST_SYNC_COUNT);
  const at = rawAt ? Number(rawAt) : NaN;
  const count = rawCount ? Number(rawCount) : 0;
  return {
    lastSyncedAt: Number.isFinite(at) && at > 0 ? at : null,
    lastSyncCount: Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0,
    lastError: store.getSetting(KEY_LAST_ERROR)?.trim() || null,
  };
}

export function saveLastSyncInfo(
  store: SettingStore,
  info: { lastSyncedAt?: number | null; lastSyncCount?: number; lastError?: string | null },
): void {
  if (info.lastSyncedAt !== undefined) {
    store.setSetting(KEY_LAST_SYNCED_AT, info.lastSyncedAt ? String(Math.floor(info.lastSyncedAt)) : '');
  }
  if (info.lastSyncCount !== undefined) {
    store.setSetting(KEY_LAST_SYNC_COUNT, String(Math.max(0, Math.floor(info.lastSyncCount))));
  }
  if (info.lastError !== undefined) {
    store.setSetting(KEY_LAST_ERROR, info.lastError ?? '');
  }
}

export function isAutoSyncDue(store: SettingStore, nowMs = Date.now()): boolean {
  const hasAnyAuth =
    getServiceSettings(store, 'trakt').auth !== null || getServiceSettings(store, 'simkl').auth !== null;
  if (!hasAnyAuth) return false;
  const { lastSyncedAt } = getLastSyncInfo(store);
  if (lastSyncedAt === null) return true;
  return nowMs - lastSyncedAt >= AUTO_SYNC_INTERVAL_MS;
}

export function getSyncedProgress(store: SettingStore, resumeKey: string): SyncedProgress | null {
  const raw = store.getSetting(`${PROGRESS_PREFIX}${resumeKey}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SyncedProgress>;
    if (
      !parsed ||
      (parsed.service !== 'trakt' && parsed.service !== 'simkl') ||
      typeof parsed.progress !== 'number' ||
      !Number.isFinite(parsed.progress)
    ) {
      return null;
    }
    return {
      service: parsed.service,
      progress: parsed.progress,
      pausedAt: typeof parsed.pausedAt === 'string' ? parsed.pausedAt : null,
      updatedAt: typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt) ? parsed.updatedAt : 0,
    };
  } catch {
    return null;
  }
}

export function saveSyncedProgress(store: SettingStore, resumeKey: string, value: SyncedProgress): void {
  const existing = getSyncedProgress(store, resumeKey);
  // Keep whichever paused timestamp is newer when both services have progress.
  if (existing && value.pausedAt && existing.pausedAt) {
    const incomingTime = Date.parse(value.pausedAt);
    const existingTime = Date.parse(existing.pausedAt);
    if (Number.isFinite(incomingTime) && Number.isFinite(existingTime) && incomingTime < existingTime) {
      return;
    }
  }
  store.setSetting(`${PROGRESS_PREFIX}${resumeKey}`, JSON.stringify(value));
}

export function clearSyncedProgress(store: SettingStore, resumeKey: string): void {
  store.setSetting(`${PROGRESS_PREFIX}${resumeKey}`, '');
}
