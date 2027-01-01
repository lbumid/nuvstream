/** Talking to add-ons. Errors from here never carry the address. */

import { hideAddress } from '../../utils/redact.ts';
import type { PluginStore } from '../plugins/database.ts';
import { createKyHttpFetcher } from '../plugins/http.ts';
import { MAX_MANIFEST_BYTES } from '../plugins/repository-parser.ts';
import { type HttpFetcher, PluginManagerError } from '../plugins/types.ts';
import { parseAddonManifest } from './manifest.ts';
import { listAddons, type NewAddon, saveAddon, updateAddon } from './store.ts';
import { addonHost, manifestUrlFrom } from './url.ts';

export const MAX_ADDON_RESPONSE_BYTES = 5 * 1024 * 1024;

/** Its message is safe to show and report. */
export class AddonError extends Error {
  override name = 'AddonError';
}

function reason(err: unknown): string {
  if (err instanceof SyntaxError) return 'The add-on did not answer with JSON.';
  if (err instanceof PluginManagerError) {
    if (err.code === 'RESPONSE_TOO_LARGE') return "The add-on's answer is too large.";
    const status = /^HTTP (\d+)/.exec(err.message)?.[1];
    if (status) return `The add-on answered HTTP ${status}.`;
  }
  return 'The add-on could not be reached.';
}

export async function fetchAddonJson(
  url: string,
  maxBytes = MAX_ADDON_RESPONSE_BYTES,
  http: HttpFetcher = createKyHttpFetcher(),
): Promise<unknown> {
  try {
    return JSON.parse(new TextDecoder().decode(await http.fetchBytes(url, maxBytes)));
  } catch (err) {
    // The cause is dropped on purpose: it names the address.
    throw new AddonError(reason(err));
  }
}

/** Reads the manifest behind what was pasted, and refuses what is not an add-on. */
export async function readAddon(text: string, http?: HttpFetcher) {
  const manifestUrl = manifestUrlFrom(text);
  if (!manifestUrl) throw new AddonError('Enter the address of an add-on.');
  hideAddress(manifestUrl);
  const json = await fetchAddonJson(manifestUrl, MAX_MANIFEST_BYTES, http);
  const parsed = parseAddonManifest(json);
  if (!parsed) throw new AddonError('This address is not an add-on.');
  let logo: string | null = null;
  try {
    const url = parsed.logo ? new URL(parsed.logo, manifestUrl) : null;
    if (url && /^https?:$/.test(url.protocol)) logo = url.toString();
  } catch {
    // A broken logo address is no reason to refuse the add-on.
  }
  const addon: NewAddon = { manifestUrl, name: parsed.name || addonHost(manifestUrl), logo, manifest: JSON.stringify(json) };
  return { addon, manifest: parsed };
}

export async function addAddon(store: PluginStore, text: string, http?: HttpFetcher): Promise<void> {
  saveAddon(store, (await readAddon(text, http)).addon);
}

/** Fetches the manifests that are still missing. True when one was filled in. */
export async function fillAddonManifests(store: PluginStore, http?: HttpFetcher): Promise<boolean> {
  const results = await Promise.all(
    listAddons(store)
      .filter((addon) => !addon.manifest)
      .map(async ({ manifestUrl }) => {
        try {
          const { addon } = await readAddon(manifestUrl, http);
          updateAddon(store, manifestUrl, { name: addon.name, logo: addon.logo, manifest: addon.manifest!, lastError: null });
          return true;
        } catch (err) {
          updateAddon(store, manifestUrl, { lastError: err instanceof AddonError ? err.message : 'The add-on could not be read.' });
          return false;
        }
      }),
  );
  return results.includes(true);
}
