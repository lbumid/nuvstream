import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, ScrollView, Switch, Text, View } from 'react-native';

import { Button, Chip, EmptyState, Input, Notice, SegmentedControl } from '@/components/ui';
import type { CatalogPlugin, InstalledPlugin, RepositoryRecord } from '@/features/plugins/types';
import { usePluginManager } from '@/features/plugins/usePluginManager';
import { useColors } from '@/theme';

type Tab = 'installed' | 'available' | 'repositories';

type Row =
  | { kind: 'installed'; plugin: InstalledPlugin }
  | { kind: 'available'; plugin: CatalogPlugin }
  | { kind: 'repository'; repo: RepositoryRecord };

const originName = (origin: string) => (origin === 'nuvio' ? 'Nuvio' : 'CloudStream');

export default function ExtensionsScreen() {
  const pm = usePluginManager();
  const colors = useColors();
  const [tab, setTab] = useState<Tab>('repositories');
  const [repoUrl, setRepoUrl] = useState('');
  const [filter, setFilter] = useState('');
  const [language, setLanguage] = useState<string | null>(null);
  const { reload } = pm;

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const installedIds = useMemo(() => new Set(pm.installed.map((p) => p.id)), [pm.installed]);
  const catalog = useMemo(() => new Map(pm.catalog.map((p) => [p.id, p])), [pm.catalog]);
  const languages = useMemo(
    () => [...new Set(pm.catalog.map((p) => p.language).filter((l): l is string => Boolean(l)))].sort(),
    [pm.catalog],
  );

  const matches = (name: string) => name.toLowerCase().includes(filter.trim().toLowerCase());
  const installable = pm.catalog.filter(
    (p) =>
      !installedIds.has(p.id) &&
      !p.unsupportedReason &&
      !p.authorDisabled &&
      matches(p.name) &&
      (language === null || p.language === language),
  );

  const rows: Row[] =
    tab === 'installed'
      ? pm.installed.filter((p) => matches(p.name)).map((plugin) => ({ kind: 'installed', plugin }))
      : tab === 'available'
        ? installable.map((plugin) => ({ kind: 'available', plugin }))
        : pm.repositories.map((repo) => ({ kind: 'repository', repo }));

  /** Plugins are third-party code, so the first install from a repository asks first. */
  const confirmInstall = (plugins: CatalogPlugin[], install: () => void) => {
    const unaccepted = pm.repositories.filter(
      (r) => !r.consentAccepted && plugins.some((p) => p.repositoryUrl === r.url),
    );
    if (unaccepted.length === 0) return install();
    Alert.alert(
      'Third-party code warning',
      `Plugins from ${unaccepted.map((r) => `"${r.name}"`).join(', ')} run inside the app and can read app data.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Install', onPress: install },
      ],
    );
  };

  const addRepository = () => {
    const url = repoUrl
      .trim()
      // CloudStream shares repositories as cloudstreamrepo:// links.
      .replace(/^cloudstreamrepo:\/\//i, 'https://')
      // A GitHub project page stands for the manifest at its root.
      .replace(
        /^(?:https?:\/\/)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i,
        'https://raw.githubusercontent.com/$1/$2/HEAD/manifest.json',
      );
    if (!url) return;
    void pm.addRepository(url);
    setRepoUrl('');
  };

  const confirmRemove = (title: string, message: string, remove: () => void) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: remove },
    ]);

  const renderRow = (row: Row) => {
    if (row.kind === 'repository') {
      const { repo } = row;
      const plugins = pm.catalog.filter((p) => p.repositoryUrl === repo.url);
      const count = plugins.length;
      const missing = plugins.filter((p) => !installedIds.has(p.id) && !p.unsupportedReason && !p.authorDisabled);
      return (
        <View className="gap-2 rounded-2xl border border-border p-3">
          <Text className="text-base font-t3-bold text-foreground">{repo.name}</Text>
          <Text className="font-t3-regular text-xs text-foreground-muted" numberOfLines={2}>
            {`${originName(repo.origin)} · ${count} plugins · ${repo.url}`}
          </Text>
          {repo.lastError ? <Notice text={repo.lastError} /> : null}
          <View className="flex-row flex-wrap gap-2">
            {missing.length > 0 ? (
              <Button
                label={`Install all (${missing.length})`}
                disabled={pm.busy}
                onPress={() => confirmInstall(missing, () => void pm.installAll(missing.map((p) => p.id)))}
              />
            ) : null}
            <Button label="Refresh" variant="secondary" disabled={pm.busy} onPress={() => void pm.refreshRepository(repo.url)} />
            <Button
              label="Remove"
              variant="plain"
              disabled={pm.busy}
              onPress={() =>
                confirmRemove('Remove repository', `Remove "${repo.name}" and its installed plugins?`, () =>
                  void pm.removeRepository(repo.url),
                )
              }
            />
          </View>
        </View>
      );
    }

    if (row.kind === 'available') {
      const { plugin } = row;
      return (
        <View className="flex-row items-center gap-3 rounded-2xl border border-border p-3">
          <View className="flex-1">
            <Text className="text-base font-t3-bold text-foreground">{plugin.name}</Text>
            <Text className="font-t3-regular text-xs text-foreground-muted" numberOfLines={2}>
              {[originName(plugin.origin), `v${plugin.version}`, plugin.language, plugin.tvTypes.join(', ') || plugin.types.join(', ')]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            {plugin.description ? (
              <Text className="font-t3-regular text-xs text-foreground-muted" numberOfLines={2}>
                {plugin.description}
              </Text>
            ) : null}
          </View>
          <Button
            label="Install"
            disabled={pm.busy}
            onPress={() => confirmInstall([plugin], () => void pm.installPlugin(plugin.id, true))}
          />
        </View>
      );
    }

    const { plugin } = row;
    return (
      <View className="gap-2 rounded-2xl border border-border p-3">
        <View className="flex-row items-center gap-3">
          <View className="flex-1">
            <Text className="text-base font-t3-bold text-foreground">{plugin.name}</Text>
            <Text className="font-t3-regular text-xs text-foreground-muted">
              {`${originName(plugin.origin)} · v${plugin.version} · ${plugin.status}`}
            </Text>
          </View>
          <Switch
            value={plugin.enabled}
            trackColor={{ true: colors.primary }}
            thumbColor="#ffffff"
            disabled={pm.busy}
            accessibilityLabel={`Enable ${plugin.name}`}
            onValueChange={(value) => void pm.setPluginEnabled(plugin.id, value)}
          />
        </View>
        {plugin.lastError ? <Notice text={plugin.lastError} /> : null}
        <View className="flex-row flex-wrap gap-2">
          {plugin.origin === 'cloudstream' ? (
            <Button
              label="Browse"
              variant="secondary"
              disabled={!plugin.enabled}
              onPress={() => router.push({ pathname: '/browse', params: { pluginId: plugin.id } })}
            />
          ) : (
            <Button
              label="Settings"
              variant="secondary"
              onPress={() => router.push({ pathname: '/plugin-settings', params: { pluginId: plugin.id } })}
            />
          )}
          {plugin.status === 'update' || (catalog.get(plugin.id)?.version ?? plugin.version) !== plugin.version ? (
            <Button label="Update" variant="secondary" disabled={pm.busy} onPress={() => void pm.updatePlugin(plugin.id)} />
          ) : null}
          {plugin.previousVersion ? (
            <Button label="Rollback" variant="plain" disabled={pm.busy} onPress={() => void pm.rollbackPlugin(plugin.id)} />
          ) : null}
          <Button label="Test" variant="plain" disabled={pm.busy} onPress={() => void pm.testPlugin(plugin.id)} />
          <Button
            label="Remove"
            variant="plain"
            disabled={pm.busy}
            onPress={() =>
              confirmRemove('Remove plugin', `Remove ${plugin.name}?`, () => void pm.uninstallPlugin(plugin.id))
            }
          />
        </View>
      </View>
    );
  };

  return (
    <View className="flex-1 bg-screen">
      <View className="gap-3 px-4 py-3">
        {pm.safeMode.active ? (
          <View className="gap-2">
            <Notice text="Safe mode is active after repeated crashes. All plugins are disabled." />
            <Button label="Exit safe mode" variant="secondary" onPress={() => void pm.exitSafeMode()} />
          </View>
        ) : null}
        <SegmentedControl
          options={[
            ['installed', `Installed ${pm.installed.length}`],
            ['available', `Browse ${pm.catalog.filter((p) => !installedIds.has(p.id)).length}`],
            ['repositories', `Repos ${pm.repositories.length}`],
          ]}
          value={tab}
          onChange={(next) => {
            setTab(next);
            setFilter('');
            pm.clearNotice();
          }}
        />

        {tab === 'repositories' ? (
          <View className="flex-row items-center gap-2">
            <Input
              value={repoUrl}
              onChangeText={setRepoUrl}
              onSubmitEditing={addRepository}
              placeholder="Repository or manifest URL"
              keyboardType="url"
              accessibilityLabel="Repository URL"
              className="flex-1"
            />
            <Button label="Add" disabled={pm.busy} onPress={addRepository} />
          </View>
        ) : (
          <Input value={filter} onChangeText={setFilter} placeholder="Filter by name" />
        )}

        {tab === 'available' && languages.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <Chip label="Any language" selected={language === null} onPress={() => setLanguage(null)} />
            {languages.map((l) => (
              <Chip key={l} label={l} selected={language === l} onPress={() => setLanguage(l)} />
            ))}
          </ScrollView>
        ) : null}

        {tab === 'available' && installable.length > 1 ? (
          <Button
            label={`Install all (${installable.length})`}
            variant="secondary"
            disabled={pm.busy}
            onPress={() => confirmInstall(installable, () => void pm.installAll(installable.map((p) => p.id)))}
          />
        ) : null}
        {tab === 'installed' && pm.installed.length > 0 ? (
          <Button label="Update all" variant="secondary" disabled={pm.busy} onPress={() => void pm.updateAll()} />
        ) : null}

        {pm.busy ? <Text className="font-t3-regular text-sm text-foreground-muted">Working…</Text> : null}
        {pm.error ? <Notice text={pm.error} /> : null}
        {pm.message ? <Notice text={pm.message} tone="info" /> : null}
      </View>

      <FlatList
        data={rows}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(row) => (row.kind === 'repository' ? row.repo.url : row.plugin.id)}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, gap: 10 }}
        renderItem={({ item }) => renderRow(item)}
        ListEmptyComponent={
          <EmptyState
            title={
              pm.loading ? 'Loading…' : tab === 'repositories' ? 'No repositories' : tab === 'available' ? 'Nothing to install' : 'Nothing installed'
            }
            detail={
              pm.loading
                ? undefined
                : tab === 'repositories'
                  ? 'Paste a CloudStream repository or Nuvio manifest URL above.'
                  : tab === 'available'
                    ? 'Add a repository, or everything from your repositories is installed.'
                    : 'Install extensions from Browse.'
            }
          />
        }
      />
    </View>
  );
}
