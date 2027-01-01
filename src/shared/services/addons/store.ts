import { asc, eq, max } from 'drizzle-orm';

import { hideAddress } from '../../utils/redact.ts';
import type { PluginStore } from '../plugins/database.ts';
import { addons } from '../plugins/schema.ts';
import { type AddonManifest, parseAddonManifest } from './manifest.ts';
import { addonHost, addonId, manifestUrlFrom } from './url.ts';

/** Where subtitle add-ons were saved before they had a table. */
const OLD_KEY = 'subtitle_addons';

export type Addon = {
  id: string;
  manifestUrl: string;
  name: string;
  logo: string | null;
  /** Null until it could be fetched. Such an add-on is used for subtitles only. */
  manifest: AddonManifest | null;
  enabled: boolean;
  lastError: string | null;
};

export type NewAddon = {
  manifestUrl: string;
  name: string;
  logo?: string | null;
  /** The whole manifest as JSON text. */
  manifest?: string | null;
};

function readManifest(raw: string | null): AddonManifest | null {
  try {
    return parseAddonManifest(JSON.parse(raw ?? 'null'));
  } catch {
    return null;
  }
}

const nextOrder = (store: PluginStore) => (store.db.select({ last: max(addons.sortOrder) }).from(addons).get()?.last ?? 0) + 1;

/** Moves subtitle add-ons saved as a setting into the table, once. */
function moveSubtitleAddons(store: PluginStore): void {
  const raw = store.getSetting(OLD_KEY);
  if (!raw || raw === '[]') return;
  let saved: unknown;
  try {
    saved = JSON.parse(raw);
  } catch {
    return;
  }
  if (!Array.isArray(saved)) return;
  store.transaction(() => {
    for (const entry of saved) {
      if (typeof entry?.url !== 'string') continue;
      const url = manifestUrlFrom(entry.url) ?? `${entry.url}/manifest.json`;
      const name = typeof entry.name === 'string' && entry.name ? entry.name : addonHost(url);
      store.db
        .insert(addons)
        .values({ url, name, enabled: true, sortOrder: nextOrder(store), addedAt: Date.now() })
        .onConflictDoNothing()
        .run();
    }
    store.setSetting(OLD_KEY, '[]');
  });
}

export function listAddons(store: PluginStore): Addon[] {
  moveSubtitleAddons(store);
  return store.db
    .select()
    .from(addons)
    .orderBy(asc(addons.sortOrder))
    .all()
    .map((row) => {
      hideAddress(row.url);
      return {
        id: addonId(row.url),
        manifestUrl: row.url,
        name: row.name,
        logo: row.logo,
        manifest: readManifest(row.manifest),
        enabled: row.enabled,
        lastError: row.lastError,
      };
    });
}

/** Adds the add-on, or renews it and switches it on if it is already there. */
export function saveAddon(store: PluginStore, addon: NewAddon): void {
  moveSubtitleAddons(store);
  const values = { name: addon.name, logo: addon.logo ?? null, manifest: addon.manifest ?? null };
  store.db
    .insert(addons)
    .values({ ...values, url: addon.manifestUrl, enabled: true, sortOrder: nextOrder(store), addedAt: Date.now() })
    // Without a manifest, what is already saved stays.
    .onConflictDoUpdate({
      target: addons.url,
      set: addon.manifest ? { ...values, enabled: true, lastError: null } : { enabled: true },
    })
    .run();
}

export function updateAddon(
  store: PluginStore,
  manifestUrl: string,
  changes: { enabled?: boolean; name?: string; logo?: string | null; manifest?: string; lastError?: string | null },
): void {
  store.db.update(addons).set(changes).where(eq(addons.url, manifestUrl)).run();
}

export function removeAddon(store: PluginStore, manifestUrl: string): void {
  store.db.delete(addons).where(eq(addons.url, manifestUrl)).run();
}
