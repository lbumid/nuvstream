import { Button, Column, Host, List, ListItem, Row, Switch, Text } from '@expo/ui';
import { useMemo, useState } from 'react';
import { Alert, Text as RNText, TextInput, View } from 'react-native';

import { usePluginManager } from '@/features/plugins/usePluginManager';
import type { CatalogPlugin, RepositoryRecord } from '@/features/plugins/types';

type Tab = 'installed' | 'available' | 'repositories';

export default function PluginsScreen() {
  const pm = usePluginManager();
  const [tab, setTab] = useState<Tab>('repositories');
  const [repoUrl, setRepoUrl] = useState('');

  const repoMap = useMemo(
    () => new Map<string, RepositoryRecord>(pm.repositories.map((r) => [r.url, r])),
    [pm.repositories],
  );
  const installedIds = useMemo(() => new Set(pm.installed.map((p) => p.id)), [pm.installed]);

  const handleAddRepo = () => {
    const trimmed = repoUrl.trim();
    if (!trimmed) return;
    pm.addRepository(trimmed);
    setRepoUrl('');
  };

  const handleInstall = (plugin: CatalogPlugin) => {
    const repo = repoMap.get(plugin.repositoryUrl);
    if (repo && !repo.consentAccepted) {
      Alert.alert(
        'Third-party code warning',
        `Plugins from "${repo.name}" run inside the app with access to app data. Install ${plugin.name}?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Install', onPress: () => pm.installPlugin(plugin.id, true) },
        ],
      );
      return;
    }
    pm.installPlugin(plugin.id, true);
  };

  const handleRemoveRepo = (repo: RepositoryRecord) => {
    Alert.alert(
      'Remove repository',
      `Remove "${repo.name}" and delete all plugins installed from it?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => pm.removeRepository(repo.url) },
      ],
    );
  };

  return (
    <View className="flex-1 bg-white">
      {pm.safeMode.active ? (
        <View className="flex-row items-center justify-between border-b border-red-200 bg-red-50 px-4 py-3">
          <RNText className="flex-1 pr-3 text-sm font-medium text-red-800">
            Safe mode is active after repeated crashes. All plugins are disabled.
          </RNText>
          <Host matchContents>
            <Button label="Exit" variant="outlined" onPress={pm.exitSafeMode} />
          </Host>
        </View>
      ) : null}

      <View className="flex-row gap-2 border-b border-slate-200 px-4 py-3">
        <Host style={{ flex: 1 }}>
          <Button
            label={`Installed (${pm.installed.length})`}
            variant={tab === 'installed' ? 'filled' : 'outlined'}
            onPress={() => setTab('installed')}
          />
        </Host>
        <Host style={{ flex: 1 }}>
          <Button
            label={`Available (${pm.catalog.length})`}
            variant={tab === 'available' ? 'filled' : 'outlined'}
            onPress={() => setTab('available')}
          />
        </Host>
        <Host style={{ flex: 1 }}>
          <Button
            label={`Repos (${pm.repositories.length})`}
            variant={tab === 'repositories' ? 'filled' : 'outlined'}
            onPress={() => setTab('repositories')}
          />
        </Host>
      </View>

      {pm.error ? (
        <View className="border-b border-red-200 bg-red-50 px-4 py-2">
          <RNText className="text-sm text-red-700">{pm.error}</RNText>
        </View>
      ) : null}
      {pm.message ? (
        <View className="border-b border-emerald-200 bg-emerald-50 px-4 py-2">
          <RNText className="text-sm text-emerald-800">{pm.message}</RNText>
        </View>
      ) : null}

      {tab === 'repositories' ? (
        <View className="border-b border-slate-200 px-4 py-3">
          <View className="flex-row items-center gap-2">
            <TextInput
              value={repoUrl}
              onChangeText={setRepoUrl}
              placeholder="Repository or manifest URL"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
            <Host matchContents>
              <Button label={pm.busy ? '...' : 'Add'} onPress={handleAddRepo} />
            </Host>
          </View>
          <View className="mt-3">
            <Host matchContents>
              <Switch
                label="Automatic updates (off by default)"
                value={pm.settings.autoUpdateEnabled}
                onValueChange={pm.setAutoUpdateEnabled}
              />
            </Host>
          </View>
        </View>
      ) : null}

      {tab === 'installed' && pm.installed.length > 0 ? (
        <View className="flex-row justify-end border-b border-slate-200 px-4 py-2">
          <Host matchContents>
            <Button label="Update all" variant="outlined" onPress={pm.updateAll} />
          </Host>
        </View>
      ) : null}

      <Host style={{ flex: 1 }}>
        <List>
          {pm.loading ? (
            <ListItem>
              <Text>Loading plugin manager…</Text>
            </ListItem>
          ) : null}

          {!pm.loading && tab === 'repositories' ? (
            pm.repositories.length === 0 ? (
              <ListItem supportingText="Paste a CloudStream repository URL or Nuvio manifest URL above.">
                <Text>No repositories added</Text>
              </ListItem>
            ) : (
              pm.repositories.map((repo) => (
                <ListItem
                  key={repo.url}
                  supportingText={`${repo.origin} · ${repo.url}${repo.lastError ? ` · Error: ${repo.lastError}` : ''}`}
                  trailing={
                    <Row spacing={4}>
                      <Button
                        label="Refresh"
                        variant="text"
                        onPress={() => pm.refreshRepository(repo.url)}
                      />
                      <Button
                        label="Remove"
                        variant="text"
                        onPress={() => handleRemoveRepo(repo)}
                      />
                    </Row>
                  }
                >
                  <Text>{repo.name}</Text>
                </ListItem>
              ))
            )
          ) : null}

          {!pm.loading && tab === 'available' ? (
            pm.catalog.length === 0 ? (
              <ListItem supportingText="Add a repository first to see available plugins.">
                <Text>No available plugins</Text>
              </ListItem>
            ) : (
              pm.catalog.map((plugin) => {
                const isInstalled = installedIds.has(plugin.id);
                const stateLabel = plugin.unsupportedReason
                  ? `Unsupported: ${plugin.unsupportedReason}`
                  : plugin.authorDisabled
                    ? 'Disabled by author'
                    : isInstalled
                      ? 'Installed'
                      : `v${plugin.version}`;
                return (
                  <ListItem
                    key={plugin.id}
                    supportingText={`${plugin.origin} · ${stateLabel}`}
                    trailing={
                      !plugin.unsupportedReason && !plugin.authorDisabled && !isInstalled ? (
                        <Button
                          label="Install"
                          variant="outlined"
                          onPress={() => handleInstall(plugin)}
                        />
                      ) : undefined
                    }
                  >
                    <Text>{plugin.name}</Text>
                  </ListItem>
                );
              })
            )
          ) : null}

          {!pm.loading && tab === 'installed' ? (
            pm.installed.length === 0 ? (
              <ListItem supportingText="Install plugins from the Available tab.">
                <Text>No plugins installed</Text>
              </ListItem>
            ) : (
              pm.installed.map((plugin) => (
                <ListItem
                  key={plugin.id}
                  supportingText={
                    <Column spacing={4}>
                      <Text>
                        {`${plugin.origin} · v${plugin.version} · ${plugin.status}${plugin.lastError ? ` · ${plugin.lastError}` : ''}`}
                      </Text>
                      <Row spacing={4}>
                        {plugin.status === 'update' ? (
                          <Button
                            label="Update"
                            variant="text"
                            onPress={() => pm.updatePlugin(plugin.id)}
                          />
                        ) : null}
                        {plugin.previousVersion ? (
                          <Button
                            label="Rollback"
                            variant="text"
                            onPress={() => pm.rollbackPlugin(plugin.id)}
                          />
                        ) : null}
                        <Button
                          label="Test"
                          variant="text"
                          onPress={() => pm.testPlugin(plugin.id)}
                        />
                        <Button
                          label="Remove"
                          variant="text"
                          onPress={() => pm.uninstallPlugin(plugin.id)}
                        />
                      </Row>
                    </Column>
                  }
                  trailing={
                    <Switch
                      value={plugin.enabled}
                      onValueChange={(value) => pm.setPluginEnabled(plugin.id, value)}
                    />
                  }
                >
                  <Text>{plugin.name}</Text>
                </ListItem>
              ))
            )
          ) : null}
        </List>
      </Host>
    </View>
  );
}
