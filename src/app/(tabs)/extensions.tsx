import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Addon } from '@/shared/services/addons/store';
import { addonHost } from '@/shared/services/addons/url';
import { Screen } from '@/shared/ui/screen';
import { ThemedSwitch } from '@/shared/ui/themed-switch';
import { Button, Chip, EmptyState, Input, Notice, SegmentedControl } from '@/shared/ui/controls';
import { splitLanguages } from '@/shared/services/plugins/languages';
import { splitLinks } from '@/shared/services/plugins/repository-link';
import type { CatalogPlugin, InstalledPlugin, RepositoryRecord } from '@/shared/services/plugins/types';
import { SHORT_DISCLAIMER } from '@/shared/services/legal/disclaimer';
import { usePluginManager } from '@/shared/services/plugins/use-plugin-manager';
import {
  extensionTest,
  runProviderTests,
  stopProviderTests,
  testSummary,
  useProviderTests,
} from '@/shared/services/providers/test-store';

type Tab = 'installed' | 'available' | 'repositories';

const SHOWN = ['All', 'Nuvio', 'CloudStream', 'Enabled', 'Disabled', 'Failed test'] as const;

type Row =
  | { kind: 'installed'; plugin: InstalledPlugin }
  | { kind: 'available'; plugin: CatalogPlugin }
  | { kind: 'repository'; repo: RepositoryRecord }
  | { kind: 'addon'; addon: Addon };

const originName = (origin: string) => (origin === 'nuvio' ? 'Nuvio' : 'CloudStream');

/** Said before third-party code is installed for the first time. */
const codeWarning = (repos: RepositoryRecord[]) =>
  `Plugins from ${repos.map((r) => `"${r.name}"`).join(', ')} run inside the app and can read app data.\n\n${SHORT_DISCLAIMER}`;

export default function ExtensionsTab() {
  return <ExtensionsScreen back={false} />;
}

/** Also opened from Settings while its tab is hidden. */
export function ExtensionsScreen({ back = true }: { back?: boolean }) {
  const insets = useSafeAreaInsets();
  const pm = usePluginManager();
  const [tab, setTab] = useState<Tab>('repositories');
  const [repoUrl, setRepoUrl] = useState('');
  const [filter, setFilter] = useState('');
  const [language, setLanguage] = useState<string | null>(null);
  const [shown, setShown] = useState<(typeof SHOWN)[number]>('All');
  const tests = useProviderTests();
  const { reload } = pm;

  // A repository link that opened the app is only filled in; adding it stays up to the user.
  const { add, at } = useLocalSearchParams<{ add?: string; at?: string }>();
  const [openedAt, setOpenedAt] = useState<string>();
  if (add && at !== openedAt) {
    setOpenedAt(at);
    setTab('repositories');
    setRepoUrl(add);
  }

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const installedIds = useMemo(() => new Set(pm.installed.map((p) => p.id)), [pm.installed]);
  const catalog = useMemo(() => new Map(pm.catalog.map((p) => [p.id, p])), [pm.catalog]);
  const languages = useMemo(
    () => [...new Set(pm.catalog.flatMap((p) => splitLanguages(p.language)))].sort(),
    [pm.catalog],
  );

  const matches = (name: string) => name.toLowerCase().includes(filter.trim().toLowerCase());
  const installable = pm.catalog.filter(
    (p) =>
      !installedIds.has(p.id) &&
      !p.unsupportedReason &&
      !p.authorDisabled &&
      matches(p.name) &&
      (language === null || splitLanguages(p.language).includes(language)),
  );

  const providers = pm.installed.filter((p) => {
    if (!matches(p.name)) return false;
    if (shown === 'Nuvio' || shown === 'CloudStream') return originName(p.origin) === shown;
    if (shown === 'Enabled') return p.enabled;
    if (shown === 'Disabled') return !p.enabled;
    const result = extensionTest(tests.results, p);
    return shown === 'Failed test' ? Boolean(result && !result.running && result.status === 'error') : true;
  });
  const enabledCount = providers.filter((p) => p.enabled).length;
  const setShownEnabled = (enabled: boolean) =>
    void pm.setPluginsEnabled(
      providers.map((p) => p.id),
      enabled,
    );

  const rows: Row[] =
    tab === 'installed'
      ? providers.map((plugin) => ({ kind: 'installed', plugin }))
      : tab === 'available'
        ? installable.map((plugin) => ({ kind: 'available', plugin }))
        : [
            ...pm.repositories.map((repo): Row => ({ kind: 'repository', repo })),
            ...pm.addons.map((addon): Row => ({ kind: 'addon', addon })),
          ];

  /** Plugins are third-party code, so the first install from a repository asks first. */
  const confirmInstall = (plugins: CatalogPlugin[], install: () => void) => {
    const unaccepted = pm.repositories.filter(
      (r) => !r.consentAccepted && plugins.some((p) => p.repositoryUrl === r.url),
    );
    if (unaccepted.length === 0) return install();
    Alert.alert('Third-party code warning', codeWarning(unaccepted), [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Install', onPress: install },
    ]);
  };

  const addRepositories = async () => {
    const links = splitLinks(repoUrl);
    if (!links.length) return;
    const { added, failed, installable: found } = await pm.addRepositories(links);
    // Links that failed stay in the field, to be corrected.
    setRepoUrl(failed.join('\n'));
    if (!found.length) return;
    const label = `Install all (${found.length})`;
    Alert.alert(`${label}?`, codeWarning(added), [
      { text: 'Cancel', style: 'cancel' },
      { text: label, onPress: () => void pm.installAll(found.map((p) => p.id)) },
    ]);
  };

  const confirmRemove = (title: string, message: string, remove: () => void) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: remove },
    ]);

  const renderRow = (row: Row) => {
    if (row.kind === 'addon') {
      const { addon } = row;
      return (
        <View className="flex-row items-center gap-3 rounded-2xl border border-border p-3">
          <View className="flex-1">
            <Text className="text-base font-t3-bold text-foreground">{addon.name}</Text>
            <Text className="font-t3-regular text-xs text-foreground-muted" numberOfLines={2}>
              {`Add-on · ${addonHost(addon.manifestUrl)}`}
            </Text>
            {addon.lastError ? <Notice text={addon.lastError} /> : null}
          </View>
          <Button
            label="Remove"
            variant="plain"
            disabled={pm.busy}
            onPress={() =>
              confirmRemove('Remove add-on', `Remove "${addon.name}"?`, () => void pm.removeAddon(addon.manifestUrl))
            }
          />
          <ThemedSwitch
            value={addon.enabled}
            accessibilityLabel={`Enable ${addon.name}`}
            onValueChange={(value) => void pm.setAddonEnabled(addon.manifestUrl, value)}
          />
        </View>
      );
    }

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
          {repo.skipped.length > 0 ? (
            <Text className="font-t3-regular text-xs text-foreground-muted">
              {[
                `Skipped ${repo.skipped.length}`,
                ...repo.skipped.slice(0, 3).map((s) => `${s.name}: ${s.reason}`),
                ...(repo.skipped.length > 3 ? ['…'] : []),
              ].join('\n')}
            </Text>
          ) : null}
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
    const summary = testSummary(extensionTest(tests.results, plugin));
    const update = plugin.status === 'update' || (catalog.get(plugin.id)?.version ?? plugin.version) !== plugin.version;
    return (
      <View className="flex-row items-center gap-3 rounded-2xl border border-border p-3">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${plugin.name}`}
          onPress={() => router.push({ pathname: '/provider', params: { pluginId: plugin.id } })}
          className="flex-1 active:opacity-60"
        >
          <Text className="text-base font-t3-bold text-foreground">{plugin.name}</Text>
          <Text className="font-t3-regular text-xs text-foreground-muted">
            {[originName(plugin.origin), pm.repositories.find((r) => r.url === plugin.repositoryUrl)?.name, catalog.get(plugin.id)?.language, `v${plugin.version}`, update ? 'update available' : null]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {summary ? (
            <Text
              className={`font-t3-medium text-xs ${summary.tone === 'bad' ? 'text-danger-foreground' : summary.tone === 'good' ? 'text-primary-text' : 'text-foreground-muted'}`}
            >
              {summary.text}
            </Text>
          ) : null}
        </Pressable>
        <ThemedSwitch
          value={plugin.enabled}
          accessibilityLabel={`Enable ${plugin.name}`}
          onValueChange={(value) => void pm.setPluginsEnabled([plugin.id], value)}
        />
      </View>
    );
  };

  return (
    <Screen title="Extensions" back={back}>
      <FlatList
        data={rows}
        // Given as an element, not a component, so the text fields keep focus while typing.
        ListHeaderComponent={
          <View className="gap-3 pb-1 pt-3">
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
                ['repositories', `Repos ${pm.repositories.length + pm.addons.length}`],
              ]}
              value={tab}
              onChange={(next) => {
                setTab(next);
                setFilter('');
                pm.clearNotice();
              }}
            />

            {tab === 'repositories' ? (
              <View className="gap-2">
                <View className="flex-row items-center gap-2">
                  <Input
                    value={repoUrl}
                    onChangeText={setRepoUrl}
                    multiline
                    placeholder="Repository or add-on link, or several"
                    keyboardType="url"
                    accessibilityLabel="Repository and add-on links"
                    className="max-h-32 flex-1"
                  />
                  <Button label="Add" disabled={pm.busy} onPress={() => void addRepositories()} />
                </View>
                <Text className="px-2 font-t3-regular text-xs text-foreground-muted">{SHORT_DISCLAIMER}</Text>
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
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {SHOWN.map((option) => (
                    <Chip key={option} label={option} selected={shown === option} onPress={() => setShown(option)} />
                  ))}
                </ScrollView>
                <Text className="font-t3-regular text-sm text-foreground-muted">
                  {tests.batch
                    ? `Testing ${tests.batch.done} of ${tests.batch.total}…`
                    : `${providers.length} shown · ${enabledCount} enabled · tap a name to open it`}
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  <Button label="Enable all" variant="secondary" onPress={() => setShownEnabled(true)} />
                  <Button label="Disable all" variant="secondary" onPress={() => setShownEnabled(false)} />
                  {tests.batch ? (
                    <Button label="Stop test" variant="secondary" onPress={stopProviderTests} />
                  ) : (
                    <Button
                      label={`Test ${providers.length}`}
                      variant="secondary"
                      disabled={providers.length === 0}
                      onPress={() => void runProviderTests(providers)}
                    />
                  )}
                  <Button label="Update all" variant="plain" disabled={pm.busy} onPress={() => void pm.updateAll()} />
                </View>
              </>
            ) : null}

            {pm.busy ? <Text className="font-t3-regular text-sm text-foreground-muted">Working…</Text> : null}
            {pm.error ? <Notice text={pm.error} /> : null}
            {pm.message ? <Notice text={pm.message} tone="info" /> : null}
          </View>
        }
        keyboardShouldPersistTaps="handled"
        keyExtractor={(row) =>
          row.kind === 'repository' ? row.repo.url : row.kind === 'addon' ? row.addon.id : row.plugin.id
        }
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 + (back ? insets.bottom : 0), gap: 10 }}
        renderItem={({ item }) => renderRow(item)}
        ListEmptyComponent={
          <EmptyState
            title={
              pm.loading ? 'Loading…' : tab === 'repositories' ? 'No repositories or add-ons' : tab === 'available' ? 'Nothing to install' : 'Nothing installed'
            }
            detail={
              pm.loading
                ? undefined
                : tab === 'repositories'
                  ? 'Paste CloudStream repository, Nuvio manifest or add-on links above.'
                  : tab === 'available'
                    ? 'Add a repository, or everything from your repositories is installed.'
                    : 'Install extensions from Browse.'
            }
          />
        }
      />
    </Screen>
  );
}
