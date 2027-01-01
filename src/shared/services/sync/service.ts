import Constants from 'expo-constants';
import ky from 'ky';
import { useSyncExternalStore } from 'react';

import { tmdb } from '../metadata/tmdb.service';
import { saveResumePosition } from '../player/resume-store';
import { getDatabase, getPluginManager } from '../plugins/platform';
import { PlaybackScrobbler, signOutAndRevoke, syncRemotePlaybackProgress, withFreshToken } from './scrobbler';
import {
  getLastSyncInfo,
  getServiceSettings,
  getSyncedProgress,
  isAutoSyncDue,
  saveLastSyncInfo,
  resolveServiceCredentials,
  saveServiceAuth,
  saveServiceClient,
  setServiceEnabled,
} from './settings';
import {
  fetchSimklProfile,
  pollSimklDeviceToken,
  requestSimklDeviceCode,
  simklRequest,
} from './simkl-client';
import {
  type LocalChange,
  type SimklApi,
  flushSimklWrites,
  forgetSimklAccount,
  pullSimklLibrary,
  queueSimklWrite,
  saveRemoteContinueWatching,
  unwatchShow,
  writeFor,
} from './simkl-library';
import {
  fetchTraktProfile,
  pollTraktDeviceToken,
  requestTraktDeviceCode,
} from './trakt-client';
import type {
  DeviceCodeChallenge,
  DevicePollResult,
  HttpTransport,
  SyncService,
  SyncState,
  SyncedProgress,
} from './types';

const APP_VERSION = Constants.expoConfig?.version ?? '0.1.0';

const kyTransport: HttpTransport = async (request) => {
  const response = await ky(request.url, {
    method: request.method,
    headers: request.headers,
    ...(request.body !== undefined ? { body: request.body } : {}),
    timeout: 15_000,
    throwHttpErrors: false,
    retry: 0,
  });
  return {
    status: response.status,
    bodyText: await response.text(),
  };
};

export const scrobbler = new PlaybackScrobbler({
  getStore: async () => (await getPluginManager()).store,
  transport: kyTransport,
  appVersion: APP_VERSION,
});

const EMPTY_SERVICE = { enabled: true, clientId: '', clientSecret: '', auth: null };

let state: SyncState = {
  trakt: EMPTY_SERVICE,
  simkl: EMPTY_SERVICE,
  lastSyncedAt: null,
  lastSyncCount: 0,
  lastError: null,
};

const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

export function useSyncState(): SyncState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

export async function refreshSyncState(): Promise<SyncState> {
  const { store } = await getPluginManager();
  const last = getLastSyncInfo(store);
  state = {
    trakt: getServiceSettings(store, 'trakt'),
    simkl: getServiceSettings(store, 'simkl'),
    lastSyncedAt: last.lastSyncedAt,
    lastSyncCount: last.lastSyncCount,
    lastError: last.lastError,
  };
  notify();
  return state;
}

export async function hasEnvClientId(service: SyncService): Promise<boolean> {
  const { store } = await getPluginManager();
  const saved = getServiceSettings(store, service);
  if (saved.clientId) return false;
  return Boolean(resolveServiceCredentials(store, service)?.fromEnv);
}

export async function saveClientCredentials(
  service: SyncService,
  clientId: string,
  clientSecret: string,
): Promise<void> {
  const { store } = await getPluginManager();
  saveServiceClient(store, service, clientId, clientSecret);
  await refreshSyncState();
}

export async function toggleServiceEnabled(service: SyncService, enabled: boolean): Promise<void> {
  const { store } = await getPluginManager();
  setServiceEnabled(store, service, enabled);
  await refreshSyncState();
}

export async function startDeviceSignIn(service: SyncService): Promise<DeviceCodeChallenge> {
  const { store } = await getPluginManager();
  const credentials = resolveServiceCredentials(store, service);
  if (!credentials) {
    throw new Error(
      `Enter a ${service === 'trakt' ? 'Trakt' : 'Simkl'} Client ID first.`,
    );
  }
  return service === 'trakt'
    ? requestTraktDeviceCode(kyTransport, credentials)
    : requestSimklDeviceCode(kyTransport, credentials, APP_VERSION);
}

export async function pollDeviceSignIn(
  challenge: DeviceCodeChallenge,
): Promise<DevicePollResult> {
  const { store } = await getPluginManager();
  const credentials = resolveServiceCredentials(store, challenge.service);
  if (!credentials) {
    return { status: 'error', message: 'Missing Client ID.' };
  }
  const result =
    challenge.service === 'trakt'
      ? await pollTraktDeviceToken(kyTransport, credentials, challenge)
      : await pollSimklDeviceToken(kyTransport, credentials, challenge, APP_VERSION);

  if (result.status === 'approved') {
    const username =
      challenge.service === 'trakt'
        ? await fetchTraktProfile(kyTransport, credentials, result.auth.accessToken).catch(() => null)
        : await fetchSimklProfile(kyTransport, credentials, result.auth.accessToken, APP_VERSION).catch(() => null);
    // What was synced with another account says nothing about this one.
    if (challenge.service === 'simkl') {
      if (store.getSetting('sync:simkl:account') !== (username ?? '')) {
        forgetSimklAccount(await getDatabase(), store);
      }
      store.setSetting('sync:simkl:account', username ?? '');
    }
    saveServiceAuth(store, challenge.service, { ...result.auth, username });
    await refreshSyncState();
  }
  return result;
}

const libraryListeners = new Set<() => void>();

/** Called after a sync has changed what is stored on this device. */
export function onLibrarySynced(listener: () => void): () => void {
  libraryListeners.add(listener);
  return () => libraryListeners.delete(listener);
}

function simklApi(store: Parameters<typeof withFreshToken>[0]): SimklApi {
  return async <T>(method: 'GET' | 'POST', path: string, query?: Record<string, string>, body?: unknown) => {
    const result = await withFreshToken(store, kyTransport, 'simkl', APP_VERSION, async (credentials, token) => ({
      data: await simklRequest<T>(kyTransport, credentials, token, APP_VERSION, method, path, query, body),
    }));
    if (!result) throw new Error('Not signed in to Simkl.');
    return result.data;
  };
}

const posterOf = async (mediaType: 'movie' | 'tv', titleId: number) =>
  (await tmdb.getSummary(titleId, mediaType)).poster_path ?? null;

/** One queue, so a sync and a change made meanwhile never write to Simkl together. */
let simklQueue: Promise<unknown> = Promise.resolve();

function inSimklQueue<T>(run: () => Promise<T>): Promise<T> {
  const next = simklQueue.then(run, run);
  simklQueue = next.catch(() => undefined);
  return next;
}

export async function signOutService(service: SyncService): Promise<void> {
  const { store } = await getPluginManager();
  const revoking = signOutAndRevoke(store, kyTransport, service, APP_VERSION);
  if (service === 'simkl') {
    const db = await getDatabase();
    await inSimklQueue(async () => forgetSimklAccount(db, store));
    libraryListeners.forEach((listener) => listener());
  }
  await refreshSyncState();
  await revoking;
}

async function runSync(): Promise<{ syncedCount: number; errors: string[] }> {
  const { store } = await getPluginManager();
  const db = await getDatabase();
  const { items, errors, syncedCount } = await syncRemotePlaybackProgress(store, kyTransport, APP_VERSION);
  const clearResume = (resumeKey: string) => saveResumePosition(store, resumeKey, 0);
  let watchedCount = 0;

  const simkl = getServiceSettings(store, 'simkl');
  if (simkl.enabled && simkl.auth) {
    try {
      await inSimklQueue(async () => {
        const api = simklApi(store);
        // Changes made here go first, so the pull does not undo them.
        await flushSimklWrites(store, api);
        watchedCount = await pullSimklLibrary(db, store, api, posterOf, clearResume);
        // Sends the history a first sync found missing.
        await flushSimklWrites(store, api);
      });
    } catch (err) {
      errors.push(`Simkl: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  await saveRemoteContinueWatching(db, items, posterOf, clearResume);

  if (errors.length > 0) saveLastSyncInfo(store, { lastError: errors.join(' · ') });
  libraryListeners.forEach((listener) => listener());
  await refreshSyncState();
  return { syncedCount: syncedCount + watchedCount, errors };
}

let syncing: ReturnType<typeof runSync> | null = null;

export function syncPlaybackNow(): ReturnType<typeof runSync> {
  syncing ??= runSync().finally(() => {
    syncing = null;
  });
  return syncing;
}

export async function maybeAutoSyncPlayback(): Promise<void> {
  const { store } = await getPluginManager();
  await refreshSyncState();
  if (isAutoSyncDue(store)) await syncPlaybackNow();
}

/** Unmarks a show's episodes here as well as the show, for when Simkl is to lose them. */
export async function unwatchShowEverywhere(titleId: number): Promise<void> {
  const { store } = await getPluginManager();
  unwatchShow(await getDatabase(), store, `tmdb:tv:${titleId}`);
  await pushToSimkl({ kind: 'watched', mediaType: 'tv', titleId, watched: false });
}

export async function isSimklSyncing(): Promise<boolean> {
  const { store } = await getPluginManager();
  const simkl = getServiceSettings(store, 'simkl');
  return simkl.enabled && simkl.auth !== null;
}

/** Tells Simkl of a title marked watched or added to Plan to Watch here. */
export async function pushToSimkl(change: LocalChange): Promise<void> {
  const { store } = await getPluginManager();
  const simkl = getServiceSettings(store, 'simkl');
  if (!simkl.enabled || !simkl.auth) return;
  const write = writeFor(await getDatabase(), change);
  if (!write) return;
  queueSimklWrite(store, write);
  // A failed write stays queued for the next sync.
  await inSimklQueue(() => flushSimklWrites(store, simklApi(store))).catch(() => undefined);
}

export async function readSyncedProgress(resumeKey: string): Promise<SyncedProgress | null> {
  const { store } = await getPluginManager();
  return getSyncedProgress(store, resumeKey);
}

export function describeConnectedServices(current: SyncState): string {
  const active: string[] = [];
  if (current.trakt.auth) active.push('Trakt');
  if (current.simkl.auth) active.push('Simkl');
  if (active.length === 0) return 'Not connected';
  return active.join(' · ');
}
