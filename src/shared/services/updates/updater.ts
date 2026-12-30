import engine from '@engine';
import Constants from 'expo-constants';
import { Directory, File, Paths } from 'expo-file-system';
import ky from 'ky';
import { useSyncExternalStore } from 'react';

import { getPluginManager } from '@/shared/services/plugins/platform';
import { type AppUpdate, type GithubRelease, type UpdateChannel, releasesUrl, selectUpdate } from './releases';
import { type UpdateSettings, getUpdateSettings, isCheckDue, saveUpdateSettings } from './settings';

export const currentVersion = Constants.expoConfig?.version ?? '0.0.0';
/** Only APKs from the release workflow can be updated; others have a different signature. */
export const canUpdate = Boolean(Constants.expoConfig?.extra?.releaseChannel);

type State = {
  settings: UpdateSettings | null;
  checking: boolean;
  downloading: boolean;
  /** From 0 to 1 while the APK downloads; null while preparing or idle. */
  progress: number | null;
  /** Local URI and version of an APK ready for Android's installer. */
  downloadedUri: string | null;
  downloadedVersion: string | null;
  error: string | null;
  /** Whether the changelog-only bottom sheet is open. */
  changelogOpen: boolean;
};

let state: State = {
  settings: null,
  checking: false,
  downloading: false,
  progress: null,
  downloadedUri: null,
  downloadedVersion: null,
  error: null,
  changelogOpen: false,
};
const listeners = new Set<() => void>();

function set(changes: Partial<State>) {
  state = { ...state, ...changes };
  listeners.forEach((listener) => listener());
}

export function useUpdater(): State {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function save(changes: Partial<UpdateSettings>): Promise<void> {
  const { store } = await getPluginManager();
  set({ settings: saveUpdateSettings(store, currentVersion, changes) });
}

export const openChangelog = () => {
  if (state.settings?.found) set({ changelogOpen: true });
};

export const closeChangelog = () => {
  if (state.changelogOpen) set({ changelogOpen: false });
};

/** Loads the saved state and checks GitHub when a check is due. */
export async function startUpdater(): Promise<void> {
  if (!canUpdate) return;
  const { store } = await getPluginManager();
  const settings = getUpdateSettings(store, currentVersion);
  set({ settings });
  if (isCheckDue(settings, Date.now())) await checkForUpdate(false);
}

let latestCheck = 0;

export async function checkForUpdate(manual: boolean): Promise<void> {
  if (state.downloading) return;
  const check = ++latestCheck;
  set({ checking: true, error: null });
  try {
    const { store } = await getPluginManager();
    const { channel } = getUpdateSettings(store, currentVersion);
    const response = await ky.get(releasesUrl(channel), {
      headers: { accept: 'application/vnd.github+json' },
      timeout: 15_000,
      throwHttpErrors: false,
    });
    let releases: GithubRelease[] = [];
    if (response.ok) {
      const body = await response.json<GithubRelease | GithubRelease[]>();
      releases = Array.isArray(body) ? body : [body];
    } else if (response.status !== 404) {
      // 404 means that nothing has been released on this channel yet.
      throw new Error(
        response.status === 403 || response.status === 429
          ? 'GitHub is limiting requests. Try again later.'
          : `GitHub answered with HTTP ${response.status}.`,
      );
    }
    // The channel was changed while this check ran.
    if (check !== latestCheck) return;
    const found = selectUpdate(releases, { channel, currentVersion, abis: engine.getSupportedAbis() });
    const sameVersion = found !== null && state.downloadedVersion === found.version;
    await save({ found, lastCheckedAt: Date.now(), ...(manual ? { dismissed: null } : {}) });
    if (!sameVersion) {
      set({ downloadedUri: null, downloadedVersion: null, changelogOpen: false });
    }
  } catch (err) {
    if (manual && check === latestCheck) set({ error: message(err) });
  } finally {
    if (check === latestCheck) set({ checking: false });
  }
}

export async function setChannel(channel: UpdateChannel): Promise<void> {
  if (state.downloading) return;
  set({ downloadedUri: null, downloadedVersion: null, error: null, changelogOpen: false });
  await save({ channel, found: null });
  await checkForUpdate(true);
}

export const setAutoCheck = (autoCheck: boolean) => save({ autoCheck });

export async function dismissUpdate(version: string): Promise<void> {
  set({ error: null });
  await save({ dismissed: version });
}

/** Downloads the APK unless it is already here, then opens Android's installer. */
export async function installUpdate(update: AppUpdate): Promise<void> {
  if (state.downloading) return;
  if (state.settings?.dismissed === update.version) {
    await save({ dismissed: null });
  }
  const folder = new Directory(Paths.cache, 'updates');
  const apk = new File(folder, update.apkName);
  const alreadyDownloaded = apk.exists && apk.size === update.apkSize;

  if (!alreadyDownloaded) {
    set({ downloading: true, progress: null, error: null, downloadedUri: null, downloadedVersion: null });
    try {
      if (folder.exists) folder.delete();
      folder.create({ intermediates: true });
      const task = File.createDownloadTask(update.apkUrl, apk, {
        onProgress: ({ bytesWritten }) => {
          if (update.apkSize <= 0) return;
          const next = Math.min(1, bytesWritten / update.apkSize);
          // Redraws once per percent.
          if (state.progress === null || next - state.progress >= 0.01) set({ progress: next });
        },
      });
      await task.downloadAsync();
      if (!apk.exists || apk.size !== update.apkSize) throw new Error('The download is incomplete. Try again.');
      set({ downloading: false, progress: null, downloadedUri: apk.uri, downloadedVersion: update.version });
    } catch (err) {
      set({ downloading: false, progress: null, downloadedUri: null, downloadedVersion: null, error: message(err) });
      return;
    }
  } else {
    set({ error: null, downloadedUri: apk.uri, downloadedVersion: update.version });
  }

  try {
    // Android refuses the APK unless it is signed with the same key as this app.
    await engine.installApk(apk.uri);
  } catch (err) {
    set({ error: message(err) });
  }
}
