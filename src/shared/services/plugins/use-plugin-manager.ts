import { useCallback, useEffect, useState } from 'react';

import { recordErrorReport } from '@/shared/services/errorReports/platform';
import { getPluginManager } from './platform';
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
};

const EMPTY_SNAPSHOT: PluginManagerSnapshot = {
  repositories: [],
  catalog: [],
  installed: [],
  settings: { autoUpdateEnabled: false },
  safeMode: { active: false, crashTimestamps: [], triggeredAt: null },
};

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
    });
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
    addRepository: (url: string) =>
      runAction(async () => {
        const manager = await getPluginManager();
        const repo = await manager.addRepository(url);
        return `Added ${repo.name} (${repo.origin})`;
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
