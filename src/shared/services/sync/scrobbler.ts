import { clampProgress, isResumableProgress, resumeKeyFromRemotePlayback } from './media-ids.ts';
import {
  type SettingStore,
  getServiceSettings,
  isAuthExpiring,
  resolveServiceCredentials,
  saveLastSyncInfo,
  saveServiceAuth,
  saveSyncedProgress,
} from './settings.ts';
import { fetchSimklPlayback, refreshSimklToken, scrobbleSimkl } from './simkl-client.ts';
import { SyncApiError, fetchTraktPlayback, refreshTraktToken, scrobbleTrakt } from './trakt-client.ts';
import type {
  HttpTransport,
  MediaIds,
  RemotePlaybackItem,
  ScrobbleAction,
  ServiceAuth,
  ServiceCredentials,
  SyncService,
} from './types.ts';

const MAX_CONSECUTIVE_FAILURES = 3;
const SERVICES: readonly SyncService[] = ['trakt', 'simkl'];

function mediaIdentity(media: MediaIds): string {
  const idPart = media.imdbId ?? `tmdb:${media.tmdbId ?? 'none'}`;
  return media.kind === 'episode' ? `${idPart}:s${media.season}e${media.episode}` : idPart;
}

/** Runs an authenticated API call, refreshing the token when expiring or after a 401. */
export async function withFreshToken<T>(
  store: SettingStore,
  transport: HttpTransport,
  service: SyncService,
  appVersion: string,
  operation: (credentials: ServiceCredentials, accessToken: string) => Promise<T>,
  nowMs = Date.now(),
): Promise<T | null> {
  const settings = getServiceSettings(store, service);
  if (!settings.enabled || !settings.auth) return null;
  const credentials = resolveServiceCredentials(store, service);
  if (!credentials) return null;

  let auth: ServiceAuth = settings.auth;
  const refresh = async (): Promise<ServiceAuth> => {
    const next =
      service === 'trakt'
        ? await refreshTraktToken(transport, credentials, auth)
        : await refreshSimklToken(transport, credentials, auth, appVersion);
    saveServiceAuth(store, service, next);
    auth = next;
    return next;
  };

  if (isAuthExpiring(auth, nowMs) && auth.refreshToken) {
    try {
      await refresh();
    } catch (err) {
      if (err instanceof SyncApiError && (err.status === 400 || err.status === 401)) {
        saveServiceAuth(store, service, null);
      }
      throw err;
    }
  }

  try {
    return await operation(credentials, auth.accessToken);
  } catch (err) {
    const isUnauthorized = err instanceof SyncApiError && err.status === 401;
    if (!isUnauthorized || !auth.refreshToken) {
      if (isUnauthorized) saveServiceAuth(store, service, null);
      throw err;
    }
    try {
      await refresh();
    } catch (refreshErr) {
      if (refreshErr instanceof SyncApiError && (refreshErr.status === 400 || refreshErr.status === 401)) {
        saveServiceAuth(store, service, null);
      }
      throw refreshErr;
    }
    return await operation(credentials, auth.accessToken);
  }
}

/**
 * Event-driven scrobbler for Trakt and Simkl.
 * Sends calls only on real player state transitions (start, pause, stop), never on timers or seeks.
 */
export class PlaybackScrobbler {
  private readonly getStore: () => Promise<SettingStore>;
  private readonly transport: HttpTransport;
  private readonly appVersion: string;
  private readonly now: () => number;

  private activeMedia: MediaIds | null = null;
  private activeKey: string | null = null;
  private lastAction: ScrobbleAction | null = null;
  private consecutiveFailures: Record<SyncService, number> = { trakt: 0, simkl: 0 };
  private queue: Promise<void> = Promise.resolve();

  constructor(options: {
    getStore: () => Promise<SettingStore>;
    transport: HttpTransport;
    appVersion: string;
    now?: () => number;
  }) {
    this.getStore = options.getStore;
    this.transport = options.transport;
    this.appVersion = options.appVersion;
    this.now = options.now ?? Date.now;
  }

  /** Reports that playback started or resumed for the given item. */
  start(media: MediaIds, positionSeconds: number, durationSeconds: number): Promise<void> {
    const key = mediaIdentity(media);
    if (this.activeKey && this.activeKey !== key) {
      this.resetSessionState();
    }
    if (this.activeKey === key && this.lastAction === 'start') {
      return this.queue;
    }
    this.activeMedia = media;
    this.activeKey = key;
    this.lastAction = 'start';
    const progress = clampProgress(positionSeconds, durationSeconds);
    return this.enqueue('start', media, progress);
  }

  /** Reports that playback paused. */
  pause(media: MediaIds, positionSeconds: number, durationSeconds: number): Promise<void> {
    const key = mediaIdentity(media);
    if (this.activeKey === key && (this.lastAction === 'pause' || this.lastAction === 'stop')) {
      return this.queue;
    }
    this.activeMedia = media;
    this.activeKey = key;
    this.lastAction = 'pause';
    const progress = clampProgress(positionSeconds, durationSeconds);
    return this.enqueue('pause', media, progress);
  }

  /** Reports that playback stopped, closed, or ended naturally. */
  stop(
    media: MediaIds,
    positionSeconds: number,
    durationSeconds: number,
    ended = false,
  ): Promise<void> {
    const key = mediaIdentity(media);
    if (this.activeKey === key && this.lastAction === 'stop') {
      return this.queue;
    }
    const progress = ended ? 100 : clampProgress(positionSeconds, durationSeconds);
    this.activeMedia = media;
    this.activeKey = key;
    this.lastAction = 'stop';
    return this.enqueue('stop', media, progress);
  }

  /** Clears session tracking and resets consecutive failure counters for the next session. */
  cancel(): void {
    this.activeMedia = null;
    this.activeKey = null;
    this.lastAction = null;
    this.resetSessionState();
  }

  private resetSessionState(): void {
    this.consecutiveFailures = { trakt: 0, simkl: 0 };
  }

  private enqueue(action: ScrobbleAction, media: MediaIds, progress: number): Promise<void> {
    const run = async () => {
      let store: SettingStore;
      try {
        store = await this.getStore();
      } catch {
        return;
      }
      await Promise.all(
        SERVICES.map(async (service) => {
          if (this.consecutiveFailures[service] >= MAX_CONSECUTIVE_FAILURES) return;
          try {
            const sent = await withFreshToken(
              store,
              this.transport,
              service,
              this.appVersion,
              async (credentials, accessToken) => {
                if (service === 'trakt') {
                  await scrobbleTrakt(
                    this.transport,
                    credentials,
                    accessToken,
                    action,
                    media,
                    progress,
                    this.appVersion,
                  );
                } else {
                  await scrobbleSimkl(
                    this.transport,
                    credentials,
                    accessToken,
                    action,
                    media,
                    progress,
                    this.appVersion,
                  );
                }
                return true;
              },
              this.now(),
            );
            if (sent) this.consecutiveFailures[service] = 0;
          } catch {
            this.consecutiveFailures[service] += 1;
          }
        }),
      );
    };
    this.queue = this.queue.then(run, run);
    return this.queue;
  }

  /** Current item being tracked, for diagnostics/tests. */
  get current(): { media: MediaIds | null; lastAction: ScrobbleAction | null } {
    return { media: this.activeMedia, lastAction: this.lastAction };
  }
}

/** Pulls paused playback progress from all connected services into local storage. */
export async function syncRemotePlaybackProgress(
  store: SettingStore,
  transport: HttpTransport,
  appVersion: string,
  nowMs = Date.now(),
): Promise<{ syncedCount: number; errors: string[] }> {
  const errors: string[] = [];
  const collected: RemotePlaybackItem[] = [];
  let hadService = false;

  for (const service of SERVICES) {
    const settings = getServiceSettings(store, service);
    if (!settings.enabled || !settings.auth) continue;
    hadService = true;
    try {
      const items = await withFreshToken(
        store,
        transport,
        service,
        appVersion,
        (credentials, accessToken) =>
          service === 'trakt'
            ? fetchTraktPlayback(transport, credentials, accessToken)
            : fetchSimklPlayback(transport, credentials, accessToken, appVersion),
        nowMs,
      );
      if (items) collected.push(...items);
    } catch (err) {
      errors.push(
        `${service === 'trakt' ? 'Trakt' : 'Simkl'}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  let syncedCount = 0;
  for (const item of collected) {
    if (!isResumableProgress(item.progress)) continue;
    const resumeKey = resumeKeyFromRemotePlayback(item);
    if (!resumeKey) continue;
    saveSyncedProgress(store, resumeKey, {
      service: item.service,
      progress: item.progress,
      pausedAt: item.pausedAt,
      updatedAt: nowMs,
    });
    syncedCount += 1;
  }

  if (hadService) {
    saveLastSyncInfo(store, {
      lastSyncedAt: nowMs,
      lastSyncCount: syncedCount,
      lastError: errors.length > 0 ? errors.join(' · ') : null,
    });
  }

  return { syncedCount, errors };
}
