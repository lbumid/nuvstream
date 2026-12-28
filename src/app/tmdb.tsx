import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { ListSection, SettingsPage } from '@/components/list';
import { Screen } from '@/components/Screen';
import { Button, Input, Notice } from '@/components/ui';
import { getPluginManager } from '@/features/plugins/platform';
import { getTmdbApiKey, setTmdbApiKey } from '@/features/sources/pluginSettings';

export default function TmdbScreen() {
  const [key, setKey] = useState('');
  const [saved, setSaved] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void getPluginManager().then((manager) => setKey(getTmdbApiKey(manager.store) ?? ''));
    }, []),
  );

  const save = async () => {
    setTmdbApiKey((await getPluginManager()).store, key);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <Screen title="TMDB API key">
      <SettingsPage>
        <ListSection footer="Used for Home, search and episode lists. A key is built in; replace it to use your own. Nuvio plugins can read this key.">
          <View className="gap-3 p-4">
            <Input
              value={key}
              onChangeText={setKey}
              placeholder="TMDB v3 key or v4 read token"
              secureTextEntry
              accessibilityLabel="TMDB API key"
            />
            <Button label="Save key" onPress={() => void save()} />
            {saved ? <Notice text="TMDB API key saved." tone="info" /> : null}
          </View>
        </ListSection>
      </SettingsPage>
    </Screen>
  );
}
