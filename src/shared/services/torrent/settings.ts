import type { TorrentOptions } from '../../../../modules/engine';
import type { PluginStore } from '../plugins/database.ts';

export type TorrentSettings = TorrentOptions & {
  enabled: boolean;
  hideStats: boolean;
};

/** NuvioMobile's defaults, except that uploading is limited rather than unlimited. */
export const DEFAULT_TORRENT_SETTINGS: TorrentSettings = {
  enabled: false,
  hideStats: false,
  profile: 'balanced',
  cache: '2gb',
  uploadLimit: 256 * 1024,
};

const KEY = 'torrent_settings';

export function getTorrentSettings(store: PluginStore): TorrentSettings {
  try {
    const saved = JSON.parse(store.getSetting(KEY) ?? '{}') as Partial<TorrentSettings>;
    return { ...DEFAULT_TORRENT_SETTINGS, ...saved };
  } catch {
    return DEFAULT_TORRENT_SETTINGS;
  }
}

export function saveTorrentSettings(store: PluginStore, changes: Partial<TorrentSettings>): TorrentSettings {
  const next = { ...getTorrentSettings(store), ...changes };
  store.setSetting(KEY, JSON.stringify(next));
  return next;
}

export const P2P_CONSENT =
  'This stream uses peer-to-peer (P2P) technology. By enabling P2P you accept that:\n\n' +
  '• Your IP address will be visible to other peers\n' +
  '• You are responsible for the content you access\n' +
  '• You have the legal right to stream it where you are\n' +
  '• Nuvstream does not host, distribute or control any of it\n\n' +
  'You can turn P2P off at any time in Settings.';
