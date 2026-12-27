import { Button, Host, Switch } from '@expo/ui';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';

import { getPluginManager } from '@/features/plugins/platform';
import { getTmdbApiKey, setTmdbApiKey } from '@/features/sources/pluginSettings';

export default function SettingsScreen() {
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
    <ScrollView className="flex-1 bg-white" contentContainerStyle={{ padding: 16, gap: 20 }}>
      <View className="rounded-xl border border-slate-200 p-4">
        <Text className="text-base font-bold text-slate-900">TMDB API Key</Text>
        <Text className="mt-1 text-xs leading-4 text-slate-600">
          Used for Discover, search, and episode lists. Warning: Nuvio plugins can read this key
          (matching Nuvio behavior).
        </Text>
        <TextInput
          value={tmdbKey}
          onChangeText={setTmdbKey}
          placeholder="Paste TMDB v3 API key or v4 read token"
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          accessibilityLabel="TMDB API key"
          className="mt-3 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900"
        />
        <View className="mt-3 flex-row items-center gap-3">
          <Host matchContents>
            <Button label="Save key" onPress={() => void handleSaveKey()} />
          </Host>
          {savedNotice ? <Text className="text-xs font-medium text-emerald-700">{savedNotice}</Text> : null}
        </View>
      </View>

      <View className="rounded-xl border border-slate-200 p-4">
        <Text className="text-base font-bold text-slate-900">Plugin Updates</Text>
        <View className="mt-2">
          <Host matchContents>
            <Switch
              label="Automatic updates (off by default)"
              value={autoUpdate}
              onValueChange={(v) => void handleToggleAutoUpdate(v)}
            />
          </Host>
        </View>
      </View>

      <View className="rounded-xl border border-slate-200 p-4">
        <Text className="text-base font-bold text-slate-900">Safe Mode</Text>
        <Text className="mt-1 text-sm text-slate-600">
          {safeModeActive
            ? 'Active after repeated crashes. All plugins are disabled.'
            : 'Inactive. Nuvstream enters safe mode after two crashes within 60 seconds.'}
        </Text>
        {safeModeActive ? (
          <View className="mt-3 self-start">
            <Host matchContents>
              <Button label="Exit safe mode" variant="outlined" onPress={() => void handleExitSafeMode()} />
            </Host>
          </View>
        ) : null}
      </View>

      <View className="rounded-xl border border-slate-200 p-4">
        <Text className="text-base font-bold text-slate-900">Diagnostics</Text>
        <Text className="mt-1 text-sm text-slate-600">
          Run Phase 0 native runtime smoke checks.
        </Text>
        <View className="mt-3 self-start">
          <Host matchContents>
            <Button
              label="Open Phase 0 checks"
              variant="outlined"
              onPress={() => router.push('/phase0')}
            />
          </Host>
        </View>
      </View>
    </ScrollView>
  );
}
