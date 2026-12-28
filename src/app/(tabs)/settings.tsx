import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';

import { P2pSection } from '@/app/(tabs)/_components/p2p-section';
import { Button, Input, Notice } from '@/shared/ui/controls';
import { DISCLAIMER, TMDB_NOTICE } from '@/shared/services/legal/disclaimer';
import { queryClient } from '@/shared/query/client';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { getTmdbApiKey, setTmdbApiKey } from '@/shared/services/sources/plugin-settings';
import { useColors } from '@/shared/ui/theme';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="gap-2">
      <Text className="px-4 font-t3-medium text-xs text-foreground-muted">{title}</Text>
      <View className="gap-3 rounded-[22px] bg-grouped-card p-4">{children}</View>
    </View>
  );
}

export default function SettingsScreen() {
  const colors = useColors();
  const [tmdbKey, setTmdbKey] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [autoUpdate, setAutoUpdate] = useState(false);
  const [safeModeActive, setSafeModeActive] = useState(false);

  const load = useCallback(async () => {
    const manager = await getPluginManager();
    setTmdbKey(getTmdbApiKey(manager.store) ?? '');
    setAutoUpdate(manager.getSettings().autoUpdateEnabled);
    setSafeModeActive((await manager.getSafeModeState()).active);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const handleSaveKey = async () => {
    const manager = await getPluginManager();
    setTmdbApiKey(manager.store, tmdbKey);
    // Pages fetched with the old key, or failed for lack of one, are asked for again.
    void queryClient.resetQueries();
    setSavedNotice('TMDB API key saved.');
    setTimeout(() => setSavedNotice(null), 2500);
  };

  const handleToggleAutoUpdate = async (value: boolean) => {
    const manager = await getPluginManager();
    manager.setAutoUpdateEnabled(value);
    setAutoUpdate(value);
  };

  const handleExitSafeMode = async () => {
    const manager = await getPluginManager();
    await manager.exitSafeMode();
    setSafeModeActive(false);
  };

  return (
    <ScrollView className="flex-1 bg-screen" contentContainerStyle={{ padding: 16, gap: 20 }}>
      <Section title="TMDB API key">
        <Text className="font-t3-regular text-sm text-foreground-muted">
          Used for Home, search and episode lists. A key is built in; replace it to use your own. Nuvio plugins can
          read this key.
        </Text>
        <Input
          value={tmdbKey}
          onChangeText={setTmdbKey}
          placeholder="TMDB v3 key or v4 read token"
          secureTextEntry
          accessibilityLabel="TMDB API key"
        />
        <Button label="Save key" onPress={() => void handleSaveKey()} />
        {savedNotice ? <Notice text={savedNotice} tone="info" /> : null}
      </Section>

      <Section title="P2P streaming">
        <P2pSection />
      </Section>

      <Section title="Extensions">
        <View className="flex-row items-center gap-3">
          <Text className="flex-1 font-t3-medium text-base text-foreground">Automatic updates</Text>
          <Switch
            value={autoUpdate}
            accessibilityLabel="Automatic updates"
            trackColor={{ true: colors.primary }}
            thumbColor="#ffffff"
            onValueChange={(v) => void handleToggleAutoUpdate(v)}
          />
        </View>
        <Text className="font-t3-regular text-sm text-foreground-muted">
          {safeModeActive
            ? 'Safe mode is active after repeated crashes. All plugins are disabled.'
            : 'Safe mode turns on after two crashes within 60 seconds.'}
        </Text>
        {safeModeActive ? (
          <Button label="Exit safe mode" variant="secondary" onPress={() => void handleExitSafeMode()} />
        ) : null}
      </Section>

      <Section title="Disclaimer">
        {[...DISCLAIMER, TMDB_NOTICE].map((paragraph) => (
          <Text key={paragraph} className="font-t3-regular text-sm leading-5 text-foreground-muted">
            {paragraph}
          </Text>
        ))}
      </Section>
    </ScrollView>
  );
}
