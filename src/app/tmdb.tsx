import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { queryClient } from '@/shared/query/client';
import { getPluginManager } from '@/shared/services/plugins/platform';
import {
  getOmdbApiKey,
  getTmdbApiKey,
  setOmdbApiKey,
  setTmdbApiKey,
} from '@/shared/services/sources/plugin-settings';
import { Button, Input, Notice } from '@/shared/ui/controls';
import { ListSection, SettingsPage } from '@/shared/ui/list';
import { Screen } from '@/shared/ui/screen';

export default function TmdbScreen() {
  const [tmdbKey, setTmdbKey] = useState('');
  const [omdbKey, setOmdbKey] = useState('');
  const [savedTmdb, setSavedTmdb] = useState(false);
  const [savedOmdb, setSavedOmdb] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void getPluginManager().then((manager) => {
        setTmdbKey(getTmdbApiKey(manager.store) ?? '');
        setOmdbKey(getOmdbApiKey(manager.store) ?? '');
      });
    }, []),
  );

  const saveTmdb = async () => {
    setTmdbApiKey((await getPluginManager()).store, tmdbKey);
    // Pages fetched with the old key, or failed for lack of one, are asked for again.
    void queryClient.resetQueries();
    setSavedTmdb(true);
    setTimeout(() => setSavedTmdb(false), 2500);
  };

  const saveOmdb = async () => {
    setOmdbApiKey((await getPluginManager()).store, omdbKey);
    void queryClient.invalidateQueries({ queryKey: ['catalog', 'omdbRatings'] });
    setSavedOmdb(true);
    setTimeout(() => setSavedOmdb(false), 2500);
  };

  return (
    <Screen title="API keys">
      <SettingsPage>
        <ListSection
          title="TMDB"
          footer="Used for Home, search and episode lists. A key is built in; replace it to use your own. Nuvio plugins can read this key."
        >
          <View className="gap-3 p-4">
            <Input
              value={tmdbKey}
              onChangeText={setTmdbKey}
              placeholder="TMDB v3 key or v4 read token"
              secureTextEntry
              accessibilityLabel="TMDB API key"
            />
            <Button label="Save TMDB key" onPress={() => void saveTmdb()} />
            {savedTmdb ? <Notice text="TMDB API key saved." tone="info" /> : null}
          </View>
        </ListSection>

        <ListSection
          title="OMDb"
          footer="Used for IMDb, Rotten Tomatoes and Metacritic ratings on details pages. Separate multiple keys with commas for automatic fallback."
        >
          <View className="gap-3 p-4">
            <Input
              value={omdbKey}
              onChangeText={setOmdbKey}
              placeholder="OMDb API key(s), e.g. key1,key2"
              secureTextEntry
              accessibilityLabel="OMDb API key"
            />
            <Button label="Save OMDb key" onPress={() => void saveOmdb()} />
            {savedOmdb ? <Notice text="OMDb API key saved." tone="info" /> : null}
          </View>
        </ListSection>
      </SettingsPage>
    </Screen>
  );
}
