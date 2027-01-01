import { useCallback, useEffect, useState } from 'react';

import { addAddon, fillAddonManifests } from '@/shared/services/addons/load';
import { type Addon, listAddons, removeAddon, updateAddon } from '@/shared/services/addons/store';
import { addonHost, manifestUrlFrom } from '@/shared/services/addons/url';
import { recordErrorReport } from '@/shared/services/errorReports/platform';
import { getPluginManager } from './platform';
import { linkLabel } from './repository-link';
import type {
  CatalogPlugin,
  InstalledPlugin,
  ManagerSettings,
  RepositoryRecord,
  SafeModeState,
} from './types';

export type PluginManagerSnapshot = {
  repositories: RepositoryRecord[];
  catalog: CatalogPlugin[];
  installed: InstalledPlugin[];
  settings: ManagerSettings;
  safeMode: SafeModeState;
  addons: Addon[];
};

const EMPTY_SNAPSHOT: PluginManagerSnapshot = {
  repositories: [],
  catalog: [],
  installed: [],
  settings: { autoUpdateEnabled: false },
  safeMode: { active: false, crashTimestamps: [], triggeredAt: null },
  addons: [],
};

/** A pasted link may be an add-on's, which can hold keys: messages keep the host only. */
const hostsOnly = (text: string) => text.replace(/[a-z][a-z0-9+.-]*:\/\/[^\s'"]+/gi, addonHost);
const hostLabel = (link: string) => (link.includes('/') ? addonHost(manifestUrlFrom(link) ?? link) : linkLabel(link));
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function usePluginManager() {
  const [snapshot, setSnapshot] = useState<PluginManagerSnapshot>(EMPTY_SNAPSHOT);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const manager = await getPluginManager();
    const safeMode = await manager.getSafeModeState();
    setSnapshot({
      repositories: manager.listRepositories(),
      catalog: manager.listCatalogPlugins(),
      installed: manager.listInstalledPlugins(),
      settings: manager.getSettings(),
      safeMode,
      addons: listAddons(manager.store),
    });
    void fillAddonManifests(manager.store)
      .then((filled) => {
        if (filled) setSnapshot((current) => ({ ...current, addons: listAddons(manager.store) }));
      })
      .catch(() => undefined);
    void manager
      .fillProviders()
      .then((filled) => {
        if (filled) setSnapshot((current) => ({ ...current, installed: manager.listInstalledPlugins() }));
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let active = true;
    reload()
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reload]);

  const runAction = useCallback(
    async (action: () => Promise<string | void>) => {
      setBusy(true);
      setError(null);
      setMessage(null);
      try {
        const resultMessage = await action();
        await reload();
        if (resultMessage) setMessage(resultMessage);
      } catch (err) {
        recordErrorReport({
          category: 'plugin_error',
          error: err,
          context: { operation: 'pluginManagerAction' },
        });
        setError(err instanceof Error ? err.message : String(err));
        await reload().catch(() => undefined);
      } finally {
        setBusy(false);
      }
    },
    [reload],
  );

  return {
    ...snapshot,
    loading,
    busy,
    error,
    message,
    clearNotice: () => {
      setError(null);
      setMessage(null);
    },
    reload,
    /** Adds the repository and add-on links one after another and says which could be added and what can now be installed. */
    addRepositories: async (links: string[]) => {
      const added = new Map<string, RepositoryRecord>();
      const failed: string[] = [];
      let installable: CatalogPlugin[] = [];
      await runAction(async () => {
        const manager = await getPluginManager();
        const errors: string[] = [];
        let addons = 0;
        for (const link of links) {
          try {
            if (/^stremio:/i.test(link)) {
              await addAddon(manager.store, link);
              addons++;
              continue;
            }
            try {
              const repo = await manager.addRepository(link);
              added.set(repo.url, repo);
            } catch (err) {
              // Not a repository: it may be an add-on. If not that either, say why the repository failed.
              await addAddon(manager.store, link).catch(() => {
                throw err;
              });
              addons++;
            }
          } catch (err) {
            const reason = hostsOnly(err instanceof Error ? err.message : String(err));
            recordErrorReport({ category: 'plugin_error', error: new Error(reason), context: { operation: 'addRepository' } });
            failed.push(link);
            errors.push(`${hostLabel(link)}: ${reason}`);
          }
        }
        if (errors.length) setError(errors.join('\n'));
        const addonCount = count(addons, 'add-on', 'add-ons');
        const where = `${addons === 1 ? 'The add-on is' : 'The add-ons are'} under Installed.`;
        if (!added.size) return addons ? `Added ${addonCount}. ${where}` : undefined;

        const catalog = [...added.keys()].flatMap((url) => manager.listCatalogPlugins(url));
        const installed = new Set(manager.listInstalledPlugins().map((p) => p.id));
        installable = catalog.filter((p) => !installed.has(p.id) && !p.unsupportedReason && !p.authorDisabled);
        const skipped = [...added.values()].reduce((sum, repo) => sum + repo.skipped.length, 0);
        return `Added ${count(added.size, 'repository', 'repositories')}: ${count(catalog.length, 'extension', 'extensions')}${skipped ? `, skipped ${skipped}` : ''}${addons ? `, ${addonCount}. ${where}` : '.'}`;
      });
      return { added: [...added.values()], failed, installable };
    },
    setAddonsEnabled: async (manifestUrls: string[], enabled: boolean) => {
      const { store } = await getPluginManager();
      for (const url of manifestUrls) updateAddon(store, url, { enabled });
      await reload();
    },
    removeAddon: (manifestUrl: string) =>
      runAction(async () => {
        removeAddon((await getPluginManager()).store, manifestUrl);
        return 'Add-on removed';
      }),
    refreshRepository: (url: string) =>
      runAction(async () => {
        const manager = await getPluginManager();
        const repo = await manager.refreshRepository(url);
        return `Refreshed ${repo.name}`;
      }),
    removeRepository: (url: string) =>
      runAction(async () => {
        const manager = await getPluginManager();
        await manager.removeRepository(url);
        return 'Repository removed';
      }),
    installPlugin: (pluginId: string, consentAccepted = false) =>
      runAction(async () => {
        const manager = await getPluginManager();
        const plugin = await manager.installPlugin(pluginId, consentAccepted);
        return `Installed ${plugin.name} v${plugin.version}`;
      }),
    installAll: (pluginIds: string[]) =>
      runAction(async () => {
        const manager = await getPluginManager();
        let installed = 0;
        const failed: string[] = [];
        for (const id of pluginIds) {
          try {
            await manager.installPlugin(id, true);
            installed++;
          } catch (err) {
            failed.push(err instanceof Error ? err.message : String(err));
          }
          setMessage(`Installing ${installed + failed.length} of ${pluginIds.length}…`);
        }
        return `Installed ${installed}, failed ${failed.length}${failed[0] ? `. First error: ${failed[0]}` : ''}`;
      }),
    updatePlugin: (pluginId: string) =>
      runAction(async () => {
        const manager = await getPluginManager();
        const plugin = await manager.updatePlugin(pluginId, false);
        return `Updated ${plugin.name} to v${plugin.version}`;
      }),
    updateAll: () =>
      runAction(async () => {
        const manager = await getPluginManager();
        const result = await manager.updateAll(false);
        return `Updated ${result.updated.length}, skipped ${Object.keys(result.skipped).length}, failed ${Object.keys(result.failed).length}`;
      }),
    rollbackPlugin: (pluginId: string) =>
      runAction(async () => {
        const manager = await getPluginManager();
        const plugin = await manager.rollbackPlugin(pluginId);
        return `Rolled back ${plugin.name} to v${plugin.version}`;
      }),
    // Switches do not go through runAction, which would grey out the screen for each tap.
    setPluginsEnabled: async (pluginIds: string[], enabled: boolean) => {
      setError(null);
      try {
        await (await getPluginManager()).setPluginsEnabled(pluginIds, enabled);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
      await reload();
    },
    setProviderEnabled: async (pluginId: string, name: string, enabled: boolean) => {
      setError(null);
      try {
        await (await getPluginManager()).setProviderEnabled(pluginId, name, enabled);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
      await reload();
    },
    uninstallPlugin: (pluginId: string) =>
      runAction(async () => {
        const manager = await getPluginManager();
        await manager.uninstallPlugin(pluginId);
        return 'Plugin uninstalled';
      }),
    testPlugin: (pluginId: string) =>
      runAction(async () => {
        const manager = await getPluginManager();
        const result = await manager.testPlugin(pluginId);
        return result.status === 'ready'
          ? `${result.name} passed test load`
          : `${result.name} failed: ${result.lastError ?? 'unknown error'}`;
      }),
    checkUpdate: (pluginId: string) =>
      runAction(async () => {
        const manager = await getPluginManager();
        const info = await manager.checkUpdate(pluginId);
        return info.available
          ? `Update available: ${info.remoteVersion}${info.reason ? ` (${info.reason})` : ''}`
          : info.reason ?? 'Up to date';
      }),
    setAutoUpdateEnabled: (enabled: boolean) =>
      runAction(async () => {
        const manager = await getPluginManager();
        manager.setAutoUpdateEnabled(enabled);
      }),
    exitSafeMode: () =>
      runAction(async () => {
        const manager = await getPluginManager();
        await manager.exitSafeMode();
        return 'Exited safe mode';
      }),
  };
}
