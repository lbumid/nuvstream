import Constants from 'expo-constants';
import ky from 'ky';
import { useSyncExternalStore } from 'react';

import { getPluginManager } from '../plugins/platform';
import { PlaybackScrobbler, syncRemotePlaybackProgress } from './scrobbler';
import {
  getLastSyncInfo,
  getServiceSettings,
  getSyncedProgress,
  isAutoSyncDue,
  resolveServiceCredentials,
  saveServiceAuth,
  saveServiceClient,
  setServiceEnabled,
} from './settings';
import {
  fetchSimklProfile,
  pollSimklDeviceToken,
  requestSimklDeviceCode,
  revokeSimklToken,
} from './simkl-client';
import {
  fetchTraktProfile,
  pollTraktDeviceToken,
  requestTraktDeviceCode,
  revokeTraktToken,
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
    saveServiceAuth(store, challenge.service, { ...result.auth, username });
    await refreshSyncState();
  }
  return result;
}

export async function signOutService(service: SyncService): Promise<void> {
  const { store } = await getPluginManager();
  const settings = getServiceSettings(store, service);
  const credentials = resolveServiceCredentials(store, service);
  if (settings.auth && credentials) {
    try {
      if (service === 'trakt') {
        await revokeTraktToken(kyTransport, credentials, settings.auth.accessToken);
      } else {
        await revokeSimklToken(kyTransport, credentials, settings.auth.accessToken, APP_VERSION);
      }
    } catch {
      // Clear local session even if remote revoke fails.
    }
  }
  saveServiceAuth(store, service, null);
  await refreshSyncState();
}

export async function syncPlaybackNow(): Promise<{ syncedCount: number; errors: string[] }> {
  const { store } = await getPluginManager();
  const result = await syncRemotePlaybackProgress(store, kyTransport, APP_VERSION);
  await refreshSyncState();
  return result;
}

export async function maybeAutoSyncPlayback(): Promise<void> {
  const { store } = await getPluginManager();
  await refreshSyncState();
  if (!isAutoSyncDue(store)) return;
  await syncRemotePlaybackProgress(store, kyTransport, APP_VERSION);
  await refreshSyncState();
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
