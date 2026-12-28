import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';

import { P2pSection } from '@/components/P2pSection';
import { ProfileAvatar } from '@/components/ProfileAvatar';
import { Button, Input, Notice } from '@/components/ui';
import { DISCLAIMER, TMDB_NOTICE } from '@/features/legal/disclaimer';
import { getPluginManager } from '@/features/plugins/platform';
import { getCharacterAvatar } from '@/features/profiles/avatars';
import { useProfiles } from '@/features/profiles/useProfiles';
import { getTmdbApiKey, setTmdbApiKey } from '@/features/sources/pluginSettings';
import { useColors } from '@/theme';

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
  const { activeProfile, profiles } = useProfiles();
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
    <ScrollView className="flex-1 bg-screen" contentContainerStyle={{ padding: 16, gap: 20 }}>
      <Section title="Profiles">
        <View className="flex-row items-center gap-3.5">
          <ProfileAvatar
            avatarId={activeProfile?.avatarId ?? 'heisenberg'}
            size={52}
            isKids={activeProfile?.isKids}
            isLocked={Boolean(activeProfile?.pin)}
          />
          <View className="flex-1 gap-0.5">
            <Text className="font-t3-bold text-base text-foreground">{activeProfile?.name ?? 'Profile 1'}</Text>
            <Text className="font-t3-regular text-xs text-foreground-muted">
              {getCharacterAvatar(activeProfile?.avatarId ?? 'heisenberg').name} • {profiles.length}{' '}
              {profiles.length === 1 ? 'profile' : 'profiles'}
            </Text>
          </View>
        </View>
        <Button label="Switch or manage profiles" variant="secondary" onPress={() => router.push('/profiles')} />
      </Section>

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
