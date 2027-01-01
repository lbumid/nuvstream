import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { askBeforeInstall } from '@/features/extensions/install-consent';
import { ExtensionCard, iconPixels } from '@/features/extensions/extension-card';
import { showAlert } from '@/shared/ui/alert-dialog';
import { Screen } from '@/shared/ui/screen';
import { ThemedSwitch } from '@/shared/ui/themed-switch';
import { Button, EmptyState, Notice, SegmentedControl } from '@/shared/ui/controls';
import { usePluginManager } from '@/shared/services/plugins/use-plugin-manager';
import type { CatalogPlugin, InstalledPlugin } from '@/shared/services/plugins/types';
import { installableCard, installedCard } from '@/shared/services/providers/card';

type Tab = 'installed' | 'available';

/** One repository: its providers, installed and not installed. */
export default function RepositoryScreen() {
  const insets = useSafeAreaInsets();
  const { url } = useLocalSearchParams<{ url: string }>();
  const pm = usePluginManager();
  const { reload } = pm;
  const [tab, setTab] = useState<Tab>('installed');

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const repo = pm.repositories.find((r) => r.url === url);
  const catalog = useMemo(() => new Map(pm.catalog.map((p) => [p.id, p])), [pm.catalog]);
  const installedIds = useMemo(() => new Set(pm.installed.map((p) => p.id)), [pm.installed]);

  if (!repo) {
    return (
      <Screen title="Repository">
        <EmptyState title={pm.loading ? 'Loading…' : 'This repository is not added.'} />
      </Screen>
    );
  }

  const plugins = pm.catalog.filter((p) => p.repositoryUrl === repo.url);
  const installed: InstalledPlugin[] = pm.installed.filter((p) => p.repositoryUrl === repo.url);
  const notInstalled = plugins.filter((p) => !installedIds.has(p.id));
  const installable = notInstalled.filter((p) => !p.unsupportedReason && !p.authorDisabled && !p.installError);

  const reasonFor = (p: CatalogPlugin): string | null =>
    p.installError
      ? `Install failed: ${p.installError}`
      : p.unsupportedReason ?? (p.authorDisabled ? 'Disabled by its author' : null);

  const confirmRemove = () =>
    showAlert('Remove repository', `Remove "${repo.name}" and its installed plugins?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => void pm.removeRepository(repo.url).then(() => router.back()),
      },
    ]);

  const rows: (InstalledPlugin | CatalogPlugin)[] = tab === 'installed' ? installed : notInstalled;

  const renderRow = (row: InstalledPlugin | CatalogPlugin) => {
    if (tab === 'installed') {
      const plugin = row as InstalledPlugin;
      return (
        <ExtensionCard
          card={installedCard(plugin, catalog.get(plugin.id), repo.name, iconPixels)}
          onPress={() => router.push({ pathname: '/provider', params: { pluginId: plugin.id } })}
        >
          <ThemedSwitch
            value={plugin.enabled}
            accessibilityLabel={`Enable ${plugin.name}`}
            onValueChange={(value) => void pm.setPluginsEnabled([plugin.id], value)}
          />
        </ExtensionCard>
      );
    }

    const plugin = row as CatalogPlugin;
    const card = installableCard(plugin, repo.name, iconPixels);
    const reason = reasonFor(plugin);
    // A failed install is retried on purpose, from here only.
    const canInstall = !plugin.unsupportedReason && !plugin.authorDisabled;
    return (
      <ExtensionCard card={{ ...card, error: reason }}>
        {canInstall ? (
          <Button
            label={plugin.installError ? 'Retry' : 'Install'}
            disabled={pm.busy}
            onPress={() => askBeforeInstall(pm.repositories, [plugin], () => void pm.installPlugin(plugin.id, true))}
          />
        ) : null}
      </ExtensionCard>
    );
  };

  return (
    <Screen title={repo.name}>
      <FlatList
        data={rows}
        ListHeaderComponent={
          <View className="gap-3 pb-1 pt-3">
            <View className="gap-1">
              <Text className="font-t3-regular text-xs text-foreground-muted" selectable>
                {`${repo.origin === 'nuvio' ? 'Nuvio' : 'CloudStream'} · ${plugins.length} providers · ${repo.url}`}
              </Text>
              {repo.lastError ? <Notice text={repo.lastError} /> : null}
            </View>
            <View className="flex-row flex-wrap gap-2">
              {installable.length > 0 ? (
                <Button
                  label={`Install all (${installable.length})`}
                  disabled={pm.busy}
                  onPress={() =>
                    askBeforeInstall(pm.repositories, installable, () =>
                      void pm.installAll(installable.map((p) => p.id)),
                    )
                  }
                />
              ) : null}
              <Button label="Refresh" variant="secondary" disabled={pm.busy} onPress={() => void pm.refreshRepository(repo.url)} />
              <Button label="Remove" variant="plain" disabled={pm.busy} onPress={confirmRemove} />
            </View>
            <SegmentedControl<Tab>
              options={[
                ['installed', `Installed ${installed.length}`],
                ['available', `Not installed ${notInstalled.length}`],
              ]}
              value={tab}
              onChange={setTab}
            />
            {pm.busy ? <Text className="font-t3-regular text-sm text-foreground-muted">Working…</Text> : null}
            {pm.error ? <Notice text={pm.error} /> : null}
            {pm.message ? <Notice text={pm.message} tone="info" /> : null}
          </View>
        }
        keyboardShouldPersistTaps="handled"
        keyExtractor={(row) => row.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 + insets.bottom, gap: 10 }}
        renderItem={({ item }) => renderRow(item)}
        ListEmptyComponent={
          <EmptyState
            title={tab === 'installed' ? 'Nothing installed from here' : 'Everything is installed'}
            detail={tab === 'installed' ? 'Install providers from the Not installed tab.' : undefined}
          />
        }
      />
    </Screen>
  );
}
