import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExtensionCard, iconPixels } from '@/features/extensions/extension-card';
import { askBeforeInstall, codeWarning } from '@/features/extensions/install-consent';
import { TestProgress, TestReport } from '@/features/extensions/test-progress';
import { RepositoryRow } from '@/features/extensions/repository-row';
import type { Addon } from '@/shared/services/addons/store';
import { addonCard, hasUpdate, installableCard, installedCard } from '@/shared/services/providers/card';
import { useColors } from '@/shared/theme/index';
import { ActionMenu } from '@/shared/ui/action-menu';
import { showAlert } from '@/shared/ui/alert-dialog';
import { ArrowDownIcon, ArrowUpIcon, ShieldPlusIcon, Trash2Icon } from '@/shared/ui/icons';
import { Screen } from '@/shared/ui/screen';
import { ThemedSwitch } from '@/shared/ui/themed-switch';
import { Button, Chip, EmptyState, Input, Notice, SegmentedControl } from '@/shared/ui/controls';
import {
  DEFAULT_BDIX_PREFERENCES,
  getBdixPreferences,
  moveBdixProvider,
  saveBdixPreferences,
  sortBdixByWorking,
  toggleBdixProvider,
  type BdixPreferences,
} from '@/shared/services/providers/bdix';
import {
  adultAllowed,
  DEFAULT_CONTENT_PREFERENCES,
  getContentPreferences,
  languageAllowed,
} from '@/shared/services/plugins/content-preferences';
import { languageName } from '@/shared/services/player/languages';
import { splitLanguages } from '@/shared/services/plugins/languages';
import { LanguageSheet } from '@/shared/ui/language-sheet';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { routes } from '@/shared/navigation/routes';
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

type Tab = 'installed' | 'available' | 'bdix' | 'repositories';

const SHOWN = ['All', 'Nuvio', 'CloudStream', 'Add-ons', 'Enabled', 'Disabled', 'Failed test'] as const;

type Row =
  | { kind: 'installed'; plugin: InstalledPlugin }
  | { kind: 'available'; plugin: CatalogPlugin }
  | { kind: 'repository'; repo: RepositoryRecord }
  | { kind: 'addon'; addon: Addon }
  | { kind: 'bdix'; plugin: InstalledPlugin; rank: number }
  | { kind: 'bdix-candidate'; plugin: InstalledPlugin };

const originName = (origin: string) => (origin === 'nuvio' ? 'Nuvio' : 'CloudStream');

export default function ExtensionsTab() {
  return <ExtensionsScreen back={false} />;
}

/** Also opened from Settings while its tab is hidden. */
export function ExtensionsScreen({ back = true }: { back?: boolean }) {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const pm = usePluginManager();
  const [tab, setTab] = useState<Tab>('repositories');
  const [repoUrl, setRepoUrl] = useState('');
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState('');
  const [language, setLanguage] = useState<string | null>(null);
  const [pickingLanguage, setPickingLanguage] = useState(false);
  const [shown, setShown] = useState<(typeof SHOWN)[number]>('All');
  const [menuAddon, setMenuAddon] = useState<Addon | null>(null);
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
  const [preferences, setPreferences] = useState(DEFAULT_CONTENT_PREFERENCES);
  const [bdix, setBdix] = useState<BdixPreferences>(DEFAULT_BDIX_PREFERENCES);
  useFocusEffect(
    useCallback(() => {
      void getPluginManager().then((m) => {
        setPreferences(getContentPreferences(m.store));
        setBdix(getBdixPreferences(m.store));
      });
    }, []),
  );
  const updateBdix = useCallback((next: BdixPreferences) => {
    setBdix(next);
    void getPluginManager().then((m) => saveBdixPreferences(m.store, next));
  }, []);
  /** What Settings, under General, leaves on offer. */
  const offered = useMemo(
    () =>
      pm.catalog.filter(
        (p) => adultAllowed([...p.types, ...p.tvTypes], preferences) && languageAllowed(p.language, preferences),
      ),
    [pm.catalog, preferences],
  );
  const languages = useMemo(
    () => [...new Set(offered.flatMap((p) => splitLanguages(p.language)))].sort((a, b) => languageName(a).localeCompare(languageName(b))),
    [offered],
  );

  const matches = (name: string) => name.toLowerCase().includes(filter.trim().toLowerCase());
  // A provider whose install failed is not offered again; its repository page shows why.
  const installable = offered.filter(
    (p) =>
      !installedIds.has(p.id) &&
      !p.unsupportedReason &&
      !p.authorDisabled &&
      !p.installError &&
      matches(p.name) &&
      (language === null || splitLanguages(p.language).includes(language)),
  );

  const shownPlugins = pm.installed.filter((p) => {
    if (!matches(p.name) || shown === 'Add-ons') return false;
    if (shown === 'Nuvio' || shown === 'CloudStream') return originName(p.origin) === shown;
    if (shown === 'Enabled') return p.enabled;
    if (shown === 'Disabled') return !p.enabled;
    const result = extensionTest(tests.results, p);
    return shown === 'Failed test' ? Boolean(result && !result.running && result.status === 'error') : true;
  });
  // Add-ons have no test and are neither kind of plugin.
  const shownAddons = pm.addons.filter((a) => {
    if (!matches(a.name)) return false;
    if (shown === 'Enabled') return a.enabled;
    if (shown === 'Disabled') return !a.enabled;
    return shown === 'All' || shown === 'Add-ons';
  });
  const shownCount = shownPlugins.length + shownAddons.length;
  const enabledCount = [...shownPlugins, ...shownAddons].filter((p) => p.enabled).length;
  const installedCount = pm.installed.length + pm.addons.length;
  const setShownEnabled = async (enabled: boolean) => {
    // The lists are taken before either switch reloads them.
    const ids = shownPlugins.map((p) => p.id);
    const urls = shownAddons.map((a) => a.manifestUrl);
    if (ids.length) await pm.setPluginsEnabled(ids, enabled);
    if (urls.length) await pm.setAddonsEnabled(urls, enabled);
  };

  const installedById = useMemo(() => new Map(pm.installed.map((p) => [p.id, p])), [pm.installed]);
  const bdixPlugins = useMemo(
    () => bdix.ids.map((id) => installedById.get(id)).filter((p): p is InstalledPlugin => Boolean(p)),
    [bdix.ids, installedById],
  );
  const bdixCandidates = pm.installed.filter((p) => !bdix.ids.includes(p.id) && matches(p.name));
  const sortBdixWorking = () => {
    updateBdix(
      sortBdixByWorking(bdix, (id) => {
        const plugin = installedById.get(id);
        if (!plugin) return 'untested';
        const result = extensionTest(tests.results, plugin);
        if (!result || result.running) return 'untested';
        return result.status === 'works' ? 'working' : 'failed';
      }),
    );
  };

  const rows: Row[] =
    tab === 'installed'
      ? [
          ...shownPlugins.map((plugin): Row => ({ kind: 'installed', plugin })),
          ...shownAddons.map((addon): Row => ({ kind: 'addon', addon })),
        ]
      : tab === 'available'
        ? installable.map((plugin) => ({ kind: 'available', plugin }))
        : tab === 'bdix'
          ? [
              ...bdixPlugins
                .filter((p) => matches(p.name))
                .map((plugin, index): Row => ({ kind: 'bdix', plugin, rank: index + 1 })),
              ...bdixCandidates.map((plugin): Row => ({ kind: 'bdix-candidate', plugin })),
            ]
          : pm.repositories.map((repo) => ({ kind: 'repository', repo }));

  const confirmInstall = (plugins: CatalogPlugin[], install: () => void) => askBeforeInstall(pm.repositories, plugins, install);

  const addRepositories = async () => {
    const links = splitLinks(repoUrl);
    if (!links.length) return;
    setAdding(true);
    let result: Awaited<ReturnType<typeof pm.addRepositories>>;
    try {
      result = await pm.addRepositories(links);
    } finally {
      setAdding(false);
    }
    const { added, installable: found } = result;
    setRepoUrl('');
    if (!found.length) return;
    const label = `Install all (${found.length})`;
    showAlert(
      `${label}?`,
      codeWarning(added),
      [
        { text: 'Cancel', style: 'cancel' },
        { text: label, onPress: () => void pm.installAll(found.map((p) => p.id)) },
      ],
      { icon: ShieldPlusIcon },
    );
  };

  const confirmRemove = (title: string, message: string, remove: () => void) =>
    showAlert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: remove },
    ]);

  const repoName = (url: string) => pm.repositories.find((r) => r.url === url)?.name;

  const renderRow = (row: Row) => {
    if (row.kind === 'addon') {
      const { addon } = row;
      return (
        <ExtensionCard card={addonCard(addon, iconPixels)} onPress={() => setMenuAddon(addon)}>
          <ThemedSwitch
            value={addon.enabled}
            accessibilityLabel={`Enable ${addon.name}`}
            onValueChange={(value) => void pm.setAddonsEnabled([addon.manifestUrl], value)}
          />
        </ExtensionCard>
      );
    }

    if (row.kind === 'repository') {
      const { repo } = row;
      const plugins = pm.catalog.filter((p) => p.repositoryUrl === repo.url);
      const missing = plugins.filter(
        (p) => !installedIds.has(p.id) && !p.unsupportedReason && !p.authorDisabled && !p.installError,
      );
      return (
        <RepositoryRow
          repo={repo}
          count={plugins.length}
          missing={missing.length}
          busy={pm.busy}
          onOpen={() => router.push(routes.repository(repo.url))}
          onInstallAll={() => confirmInstall(missing, () => void pm.installAll(missing.map((p) => p.id)))}
          onRefresh={() => void pm.refreshRepository(repo.url)}
          onRemove={() =>
            confirmRemove('Remove repository', `Remove "${repo.name}" and its installed plugins?`, () =>
              void pm.removeRepository(repo.url),
            )
          }
        />
      );
    }

    if (row.kind === 'available') {
      const { plugin } = row;
      return (
        <ExtensionCard card={installableCard(plugin, repoName(plugin.repositoryUrl), iconPixels)}>
          <Button
            label="Install"
            disabled={pm.busy}
            onPress={() => confirmInstall([plugin], () => void pm.installPlugin(plugin.id, true))}
          />
        </ExtensionCard>
      );
    }

    if (row.kind === 'bdix') {
      const { plugin, rank } = row;
      const base = installedCard(plugin, catalog.get(plugin.id), repoName(plugin.repositoryUrl), iconPixels);
      const isFirst = rank === 1;
      const isLast = rank === bdixPlugins.length;
      return (
        <ExtensionCard
          card={{ ...base, meta: `BDIX #${rank} · ${base.meta}` }}
          test={testSummary(extensionTest(tests.results, plugin))}
          onPress={() => router.push({ pathname: '/provider', params: { pluginId: plugin.id } })}
        >
          <View className="flex-row items-center gap-1">
            <Pressable
              disabled={isFirst}
              onPress={() => updateBdix(moveBdixProvider(bdix, plugin.id, 'up'))}
              accessibilityRole="button"
              accessibilityLabel={`Move ${plugin.name} up`}
              className={`rounded-lg border border-border p-1.5 active:opacity-70 ${isFirst ? 'opacity-30' : ''}`}
            >
              <ArrowUpIcon size={14} color={colors.foreground} />
            </Pressable>
            <Pressable
              disabled={isLast}
              onPress={() => updateBdix(moveBdixProvider(bdix, plugin.id, 'down'))}
              accessibilityRole="button"
              accessibilityLabel={`Move ${plugin.name} down`}
              className={`rounded-lg border border-border p-1.5 active:opacity-70 ${isLast ? 'opacity-30' : ''}`}
            >
              <ArrowDownIcon size={14} color={colors.foreground} />
            </Pressable>
            <ThemedSwitch
              value
              accessibilityLabel={`Remove ${plugin.name} from BDIX`}
              onValueChange={() => updateBdix(toggleBdixProvider(bdix, plugin.id))}
            />
          </View>
        </ExtensionCard>
      );
    }

    if (row.kind === 'bdix-candidate') {
      const { plugin } = row;
      return (
        <ExtensionCard
          card={installedCard(plugin, catalog.get(plugin.id), repoName(plugin.repositoryUrl), iconPixels)}
          test={testSummary(extensionTest(tests.results, plugin))}
          onPress={() => router.push({ pathname: '/provider', params: { pluginId: plugin.id } })}
        >
          <Button
            label="Mark BDIX"
            variant="secondary"
            onPress={() => updateBdix(toggleBdixProvider(bdix, plugin.id))}
          />
        </ExtensionCard>
      );
    }

    const { plugin } = row;
    const current = catalog.get(plugin.id);
    const base = installedCard(plugin, current, repoName(plugin.repositoryUrl), iconPixels);
    const bdixRank = bdix.ids.indexOf(plugin.id);
    return (
      <ExtensionCard
        card={bdixRank >= 0 ? { ...base, meta: `BDIX #${bdixRank + 1} · ${base.meta}` } : base}
        test={testSummary(extensionTest(tests.results, plugin))}
        onPress={() => router.push({ pathname: '/provider', params: { pluginId: plugin.id } })}
      >
        {hasUpdate(plugin, current) ? (
          <Button label="Update" variant="secondary" disabled={pm.busy} onPress={() => void pm.updatePlugin(plugin.id)} />
        ) : null}
        <ThemedSwitch
          value={plugin.enabled}
          accessibilityLabel={`Enable ${plugin.name}`}
          onValueChange={(value) => void pm.setPluginsEnabled([plugin.id], value)}
        />
      </ExtensionCard>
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
                ['installed', `Installed ${installedCount}`],
                ['available', `Browse ${offered.filter((p) => !installedIds.has(p.id)).length}`],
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
              <View className="gap-2">
                <View className="flex-row items-center gap-2">
                  <Input
                    value={repoUrl}
                    onChangeText={setRepoUrl}
                    editable={!adding}
                    multiline
                    placeholder="Repository or add-on link, or several"
                    keyboardType="url"
                    accessibilityLabel="Repository and add-on links"
                    className="max-h-32 flex-1"
                  />
                  <Button label={adding ? 'Adding…' : 'Add'} disabled={adding} onPress={() => void addRepositories()} />
                </View>
                <Text className="px-2 font-t3-regular text-xs text-foreground-muted">{SHORT_DISCLAIMER}</Text>
              </View>
            ) : (
              <Input value={filter} onChangeText={setFilter} placeholder="Filter by name" />
            )}

            {tab === 'available' && languages.length > 1 ? (
              <Button
                label={`Language: ${language === null ? 'Any' : languageName(language)}`}
                variant="secondary"
                onPress={() => setPickingLanguage(true)}
              />
            ) : null}

            {tab === 'available' && installable.length > 1 ? (
              <Button
                label={`Install all (${installable.length})`}
                variant="secondary"
                disabled={pm.busy}
                onPress={() => confirmInstall(installable, () => void pm.installAll(installable.map((p) => p.id)))}
              />
            ) : null}
            {tab === 'installed' && installedCount > 0 ? (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {SHOWN.map((option) => (
                    <Chip key={option} label={option} selected={shown === option} onPress={() => setShown(option)} />
                  ))}
                </ScrollView>
                {tests.batch ? (
                  <TestProgress {...tests.batch} />
                ) : (
                  <>
                    <Text className="font-t3-regular text-sm text-foreground-muted">
                      {`${shownCount} shown · ${enabledCount} enabled · tap a card to open it`}
                    </Text>
                    {tests.report ? <TestReport report={tests.report} /> : null}
                  </>
                )}
                <View className="flex-row flex-wrap gap-2">
                  <Button label="Enable all" variant="secondary" onPress={() => void setShownEnabled(true)} />
                  <Button label="Disable all" variant="secondary" onPress={() => void setShownEnabled(false)} />
                  {tests.batch ? (
                    <Button label="Stop test" variant="secondary" onPress={stopProviderTests} />
                  ) : (
                    <Button
                      label={`Test ${shownPlugins.length}`}
                      variant="secondary"
                      disabled={shownPlugins.length === 0}
                      onPress={() => void runProviderTests(shownPlugins)}
                    />
                  )}
                  <Button label="Update all" variant="plain" disabled={pm.busy} onPress={() => void pm.updateAll()} />
                </View>
              </>
            ) : null}

            {tab === 'bdix' ? (
              <View className="gap-2">
                <Notice
                  tone="info"
                  text="BDIX providers are fetched first in priority order. Use arrows to reorder, or test and sort working ones to the top."
                />
                {bdixPlugins.length > 0 ? (
                  <View className="flex-row flex-wrap gap-2">
                    {tests.batch ? (
                      <Button label="Stop test" variant="secondary" onPress={stopProviderTests} />
                    ) : (
                      <Button
                        label={`Test BDIX (${bdixPlugins.length})`}
                        variant="secondary"
                        onPress={() => void runProviderTests(bdixPlugins)}
                      />
                    )}
                    <Button label="Sort by working" variant="secondary" onPress={sortBdixWorking} />
                  </View>
                ) : null}
              </View>
            ) : null}

            {pm.busy ? <Text className="font-t3-regular text-sm text-foreground-muted">Working…</Text> : null}
            {pm.error ? <Notice text={pm.error} /> : null}
            {pm.message ? <Notice text={pm.message} tone="info" /> : null}
          </View>
        }
        keyboardShouldPersistTaps="handled"
        keyExtractor={(row) =>
          row.kind === 'repository'
            ? row.repo.url
            : row.kind === 'addon'
              ? row.addon.id
              : row.kind === 'bdix'
                ? `bdix:${row.plugin.id}`
                : row.kind === 'bdix-candidate'
                  ? `bdix-cand:${row.plugin.id}`
                  : row.plugin.id
        }
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 + (back ? insets.bottom : 0), gap: 10 }}
        renderItem={({ item }) => renderRow(item)}
        ListEmptyComponent={
          <EmptyState
            title={
              pm.loading
                ? 'Loading…'
                : tab === 'repositories'
                  ? 'No repositories'
                  : tab === 'available'
                    ? 'Nothing to install'
                    : tab === 'bdix'
                      ? 'No installed providers'
                      : 'Nothing installed'
            }
            detail={
              pm.loading
                ? undefined
                : tab === 'repositories'
                  ? 'Paste CloudStream repository, Nuvio manifest or add-on links above.'
                  : tab === 'available'
                    ? 'Add a repository, or everything from your repositories is installed.'
                    : tab === 'bdix'
                      ? 'Install providers first, then mark your BDIX providers here.'
                      : 'Install extensions from Browse, or add an add-on under Repos.'
            }
          />
        }
      />
      <ActionMenu
        visible={menuAddon !== null}
        onClose={() => setMenuAddon(null)}
        items={
          menuAddon
            ? [
                {
                  label: 'Remove add-on',
                  icon: Trash2Icon,
                  onPress: () =>
                    confirmRemove('Remove add-on', `Remove "${menuAddon.name}"?`, () =>
                      void pm.removeAddon(menuAddon.manifestUrl),
                    ),
                },
              ]
            : []
        }
      />
      {pickingLanguage ? (
        <LanguageSheet
          title="Language"
          emptyLabel="Any language"
          options={languages.map((l) => [l, languageName(l)] as const)}
          selected={language === null ? [] : [language]}
          onChange={([next]) => setLanguage(next ?? null)}
          onClose={() => setPickingLanguage(false)}
        />
      ) : null}
    </Screen>
  );
}
