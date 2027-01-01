import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showAlert } from '@/shared/ui/alert-dialog';
import { CheckIcon, XIcon } from '@/shared/ui/icons';
import { Screen } from '@/shared/ui/screen';
import { ThemedSwitch } from '@/shared/ui/themed-switch';
import { Button, EmptyState, Notice } from '@/shared/ui/controls';
import { toast } from '@/shared/ui/toast';
import { recordErrorReport, sendReportToAiAgent } from '@/shared/services/errorReports/platform';
import { createPlaybackSession } from '@/shared/services/player/playback-session';
import { setPendingPlaybackSession } from '@/shared/services/player/session-bridge';
import { usePluginManager } from '@/shared/services/plugins/use-plugin-manager';
import { pluginProviders } from '@/shared/services/providers/providers';
import { runProviderTest, testSummary, useProviderTests } from '@/shared/services/providers/test-store';
import { useColors } from '@/shared/theme/index';
import { Pressable } from '@/shared/ui/pressable';

/** One provider: its switch, a test that runs it for real, and everything else done to it. */
export default function ProviderScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { pluginId } = useLocalSearchParams<{ pluginId: string }>();
  const pm = usePluginManager();
  const { results } = useProviderTests();
  const { reload } = pm;
  const [picked, setPicked] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const plugin = pm.installed.find((p) => p.id === pluginId);
  if (!plugin) {
    return (
      <Screen title="Provider">
        <EmptyState title={pm.loading ? 'Loading…' : 'This provider is not installed.'} />
      </Screen>
    );
  }

  const catalog = pm.catalog.find((p) => p.id === plugin.id);
  const repo = pm.repositories.find((r) => r.url === plugin.repositoryUrl);
  // Browse and test act on one provider of an extension that has several.
  const providers = pluginProviders(plugin);
  const target = providers.find((p) => p.id === picked) ?? providers[0]!;
  const result = results.get(target.id);
  const summary = testSummary(result);
  const sources = result && !result.running ? result.sources : [];
  const update = plugin.status === 'update' || (catalog && catalog.version !== plugin.version);

  const details = [
    ['Type', plugin.origin === 'nuvio' ? 'Nuvio' : 'CloudStream'],
    ['Version', plugin.version],
    ['Repository', repo?.name],
    ['Language', catalog?.language],
    ['Content', (catalog?.tvTypes.length ? catalog.tvTypes : catalog?.types)?.join(', ')],
  ].filter((row): row is [string, string] => Boolean(row[1]));

  const play = (index: number) => {
    setPendingPlaybackSession(createPlaybackSession(`${target.name} test`, `test:${target.id}`, sources, index, 0));
    router.push('/player');
  };

  const remove = () =>
    showAlert('Remove provider', `Remove ${plugin.name}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => void pm.uninstallPlugin(plugin.id).then(() => router.back()),
      },
    ]);

  return (
    <Screen title={plugin.name}>
    <ScrollView className="flex-1" contentContainerStyle={{ padding: 16, paddingBottom: 40 + insets.bottom, gap: 14 }}>
      <View className="flex-row items-center gap-3 rounded-[22px] bg-grouped-card p-4">
        <View className="flex-1">
          <Text className="font-t3-bold text-base text-foreground">{plugin.enabled ? 'Enabled' : 'Disabled'}</Text>
          <Text className="font-t3-regular text-xs text-foreground-muted">
            {plugin.enabled ? 'Searched for sources.' : 'Left out of searches.'}
          </Text>
        </View>
        <ThemedSwitch
          value={plugin.enabled}
          accessibilityLabel={`Enable ${plugin.name}`}
          onValueChange={(value) => void pm.setPluginsEnabled([plugin.id], value)}
        />
      </View>

      <View className="gap-1">
        {details.map(([label, value]) => (
          <View key={label} className="flex-row gap-3">
            <Text className="w-24 font-t3-regular text-sm text-foreground-muted">{label}</Text>
            <Text className="flex-1 font-t3-regular text-sm text-foreground">{value}</Text>
          </View>
        ))}
      </View>
      {catalog?.description ? (
        <Text className="font-t3-regular text-sm leading-5 text-foreground-muted">{catalog.description}</Text>
      ) : null}
      {plugin.lastError ? <Notice text={plugin.lastError} /> : null}
      {pm.error ? <Notice text={pm.error} /> : null}
      {pm.message ? <Notice text={pm.message} tone="info" /> : null}
      {plugin.lastError || pm.error || (result && !result.running && result.status === 'error') ? (
        <Button
          label="Send Error to AI Agent"
          variant="secondary"
          onPress={() => {
            const failedSteps =
              result && !result.running
                ? result.steps
                    .filter((s) => !s.ok)
                    .map((s) => `${s.label}: ${s.detail}`)
                    .join(' | ')
                : '';
            const message = plugin.lastError || pm.error || failedSteps || 'Provider error';
            const report = recordErrorReport({
              category: 'provider_error',
              error: message,
              context: {
                screen: 'provider',
                operation: 'provider_screen',
                pluginId: plugin.id,
                pluginName: plugin.name,
                pluginOrigin: plugin.origin,
                pluginVersion: plugin.version,
              },
            });
            void sendReportToAiAgent(report).then((res) => {
              if (res.ok && res.method === 'webhook') toast('Sent to AI agent');
              else if (!res.ok && res.error !== 'Share dismissed') toast(res.error);
            });
          }}
        />
      ) : null}

      {providers.length > 1 ? (
        <View className="gap-2">
          <Text className="font-t3-medium text-sm text-foreground-muted">
            {`${providers.length} providers · tap one to browse or test it`}
          </Text>
          {providers.map((p) => (
            <View
              key={p.id}
              className={`flex-row items-center gap-3 rounded-2xl border p-3 ${p.id === target.id ? 'border-primary' : 'border-border'}`}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: p.id === target.id }}
                onPress={() => setPicked(p.id)}
                className="flex-1 active:opacity-60"
              >
                <Text className="font-t3-bold text-base text-foreground">{p.name}</Text>
                <Text className="font-t3-regular text-xs text-foreground-muted" numberOfLines={1}>
                  {[p.language, p.types.join(', ')].filter(Boolean).join(' · ')}
                </Text>
              </Pressable>
              <ThemedSwitch
                value={!plugin.disabledProviders?.includes(p.name)}
                disabled={!plugin.enabled}
                accessibilityLabel={`Enable ${p.name}`}
                onValueChange={(value) => void pm.setProviderEnabled(plugin.id, p.name, value)}
              />
            </View>
          ))}
        </View>
      ) : null}

      <View className="flex-row flex-wrap gap-2">
        {plugin.origin === 'cloudstream' ? (
          <Button
            label="Browse"
            variant="secondary"
            disabled={!target.enabled}
            onPress={() =>
              router.push({
                pathname: '/browse',
                params: { pluginId: plugin.id, ...(target.engineName ? { provider: target.engineName } : {}) },
              })
            }
          />
        ) : (
          <Button
            label="Settings"
            variant="secondary"
            onPress={() => router.push({ pathname: '/plugin-settings', params: { pluginId: plugin.id } })}
          />
        )}
        {update ? (
          <Button label="Update" variant="secondary" disabled={pm.busy} onPress={() => void pm.updatePlugin(plugin.id)} />
        ) : null}
        {plugin.previousVersion ? (
          <Button label="Rollback" variant="plain" disabled={pm.busy} onPress={() => void pm.rollbackPlugin(plugin.id)} />
        ) : null}
        <Button label="Remove" variant="plain" disabled={pm.busy} onPress={remove} />
      </View>

      <Button
        label={result?.running ? 'Testing…' : 'Test provider'}
        disabled={result?.running}
        onPress={() => void runProviderTest(plugin, target)}
      />
      {result?.running ? <ActivityIndicator color={colors.primary} /> : null}
      {summary && !result?.running ? (
        <Text
          className={`font-t3-bold text-base ${summary.tone === 'bad' ? 'text-danger-foreground' : summary.tone === 'good' ? 'text-primary-text' : 'text-foreground'}`}
        >
          {summary.text}
        </Text>
      ) : null}
      {result?.steps.map((step, i) => (
        <View key={i} className="flex-row gap-2">
          {step.ok ? <CheckIcon size={16} color={colors.primary} /> : <XIcon size={16} color={colors.muted} />}
          <Text className="flex-1 font-t3-regular text-sm text-foreground-muted" numberOfLines={4}>
            {`${step.label}: ${step.detail}`}
          </Text>
        </View>
      ))}
      {sources.slice(0, 20).map((source, index) => (
        <View key={source.id} className="flex-row items-center gap-3 rounded-2xl border border-border p-3">
          <Text className="flex-1 font-t3-regular text-xs text-foreground" numberOfLines={3}>
            {[source.quality ? `${source.quality}p` : null, source.type.toUpperCase(), source.title ?? source.provider]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <Button label="Play" variant="secondary" onPress={() => play(index)} />
        </View>
      ))}
    </ScrollView>
    </Screen>
  );
}
