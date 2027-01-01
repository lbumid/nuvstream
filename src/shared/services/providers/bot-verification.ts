import { listAddons, updateAddon } from '../addons/store.ts';
import { getContentPreferences } from '../plugins/content-preferences.ts';
import type { PluginStore } from '../plugins/database.ts';
import type { InstalledPlugin } from '../plugins/types.ts';
import type { SourceOrigin } from '../sources/types.ts';

/** Patterns indicating a site blocked the request with a robot/Cloudflare/security verification challenge. */
const BOT_VERIFICATION_PATTERNS: readonly RegExp[] = [
  /cloudflare/i,
  /cf-mitigated/i,
  /cf_chl/i,
  /cf_clearance/i,
  /turnstile/i,
  /just a moment/i,
  /attention required/i,
  /checking your browser/i,
  /security verification/i,
  /quick security check/i,
  /ddos-guard/i,
  /bot\s*(?:verification|protection|check|challenge)/i,
  /robot\s*(?:verification|check|challenge)/i,
  /verify\s+(?:that\s+)?you\s+are\s+(?:a\s+)?human/i,
  /human\s+verification/i,
  /not\s+a\s+robot/i,
  /\brecaptcha\b/i,
  /\bhcaptcha\b/i,
  /\bcaptcha\b/i,
  /enable javascript and cookies/i,
];

function errorText(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error instanceof Error) {
    return [error.name, error.message].filter(Boolean).join('\n');
  }
  if (error && typeof error === 'object') {
    const obj = error as Record<string, unknown>;
    return [obj.name, obj.message, obj.error].filter((v): v is string => typeof v === 'string').join('\n');
  }
  return String(error ?? '');
}

/** Returns true when an error indicates the provider requires robot/Cloudflare verification. */
export function isBotVerificationError(error: unknown): boolean {
  const text = errorText(error);
  if (!text) return false;
  return BOT_VERIFICATION_PATTERNS.some((pattern) => pattern.test(text));
}

export type BotVerificationTarget = {
  pluginId: string;
  provider: string;
  origin: SourceOrigin;
  /** CloudStream multi-provider engine name; null disables the whole plugin. */
  engineName?: string | null;
};

export type BotVerificationManager = {
  store: PluginStore;
  listInstalledPlugins(): InstalledPlugin[];
  setPluginEnabled(pluginId: string, enabled: boolean): Promise<unknown>;
  setProviderEnabled(pluginId: string, name: string, enabled: boolean): Promise<unknown>;
};

/**
 * When the user enabled `autoDisableBotVerification` and `error` is a robot/Cloudflare challenge,
 * disables the provider (or plugin/add-on) so future searches skip it.
 * Returns true if it transitioned the provider from enabled to disabled.
 */
export async function autoDisableIfBotVerification(
  manager: BotVerificationManager,
  target: BotVerificationTarget,
  error: unknown,
): Promise<boolean> {
  if (!getContentPreferences(manager.store).autoDisableBotVerification) return false;
  if (!isBotVerificationError(error)) return false;

  if (target.origin === 'addon') {
    const addon = listAddons(manager.store).find((a) => a.id === target.pluginId);
    if (!addon || !addon.enabled) return false;
    updateAddon(manager.store, addon.manifestUrl, { enabled: false });
    return true;
  }

  const plugin = manager.listInstalledPlugins().find((p) => p.id === target.pluginId);
  if (!plugin || !plugin.enabled) return false;

  if (target.origin === 'cloudstream' && target.engineName) {
    if (plugin.disabledProviders?.includes(target.engineName)) return false;
    await manager.setProviderEnabled(plugin.id, target.engineName, false);
    return true;
  }

  await manager.setPluginEnabled(plugin.id, false);
  return true;
}
