import type { PluginStore } from '../plugins/database.ts';
import { compareVersions } from '../plugins/update-rules.ts';
import type { AppUpdate, UpdateChannel } from './releases.ts';

export type UpdateSettings = {
  channel: UpdateChannel;
  autoCheck: boolean;
  lastCheckedAt: number;
  /** Found by the last check, so it is still offered after a restart. */
  found: AppUpdate | null;
  /** The version whose card was dismissed on Home. */
  dismissed: string | null;
};

type Store = Pick<PluginStore, 'getSetting' | 'setSetting'>;

const KEY = 'app_updates';
export const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

export function getUpdateSettings(store: Store, currentVersion: string): UpdateSettings {
  let saved: Partial<UpdateSettings> = {};
  try {
    saved = JSON.parse(store.getSetting(KEY) ?? '{}') as Partial<UpdateSettings>;
  } catch {
    // Damaged settings fall back to the defaults.
  }
  const found = saved.found && compareVersions(saved.found.version, currentVersion) > 0 ? saved.found : null;
  return {
    channel: saved.channel ?? (currentVersion.includes('-beta.') ? 'beta' : 'stable'),
    autoCheck: saved.autoCheck ?? true,
    lastCheckedAt: saved.lastCheckedAt ?? 0,
    dismissed: saved.dismissed ?? null,
    found,
  };
}

export function saveUpdateSettings(
  store: Store,
  currentVersion: string,
  changes: Partial<UpdateSettings>,
): UpdateSettings {
  const next = { ...getUpdateSettings(store, currentVersion), ...changes };
  store.setSetting(KEY, JSON.stringify(next));
  return next;
}

export function isCheckDue(settings: UpdateSettings, now: number): boolean {
  if (!settings.autoCheck) return false;
  // A clock that was set back must not stop checks.
  return now < settings.lastCheckedAt || now - settings.lastCheckedAt >= CHECK_INTERVAL_MS;
}
