import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { queryClient } from '@/shared/query/client';
import { getPluginManager } from '@/shared/services/plugins/platform';
import {
  getBuiltInOmdbApiKey,
  getBuiltInTmdbApiKey,
  getOwnOmdbApiKey,
  getOwnTmdbApiKey,
  setOmdbApiKey,
  setTmdbApiKey,
} from '@/shared/services/sources/plugin-settings';
import { Button, Input, Notice } from '@/shared/ui/controls';
import { IconAction } from '@/shared/ui/icon-action';
import { EyeIcon, EyeOffIcon } from '@/shared/ui/icons';
import { ListSection, SettingsPage } from '@/shared/ui/list';
import { Screen } from '@/shared/ui/screen';

/** Shows a key with its middle hidden, so the ends can be recognised without exposing it. */
function maskKey(key: string): string {
  if (key.length <= 8) return '•'.repeat(key.length);
  return `${key.slice(0, 4)}${'•'.repeat(8)}${key.slice(-4)}`;
}

type KeySectionProps = {
  title: string;
  footer: string;
  placeholder: string;
  /** The key the user saved, or null. */
  own: string | null;
  /** The key built into the app, or null when none is built in. */
  builtIn: string | null;
  onSave: (key: string) => Promise<void>;
  onReset: () => Promise<void>;
};

/** One API key: shows the key in use (masked, with reveal), lets the user add their own, and reset to the built-in key. */
function KeySection({ title, footer, placeholder, own, builtIn, onSave, onReset }: KeySectionProps) {
  const [draft, setDraft] = useState('');
  const [reveal, setReveal] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const active = own ?? builtIn;
  const sourceLabel = own ? 'Your key' : builtIn ? 'Built-in key' : 'No key';

  const flash = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice(null), 2500);
  };

  return (
    <ListSection title={title} footer={footer}>
      <View className="gap-3 p-4">
        <View className="flex-row items-center gap-3">
          <View className="min-w-0 flex-1 gap-0.5">
            <Text className="font-t3-regular text-sm text-foreground-muted">{sourceLabel}</Text>
            <Text selectable numberOfLines={1} className="font-t3-medium text-base text-foreground">
              {active ? (reveal ? active : maskKey(active)) : 'Not set'}
            </Text>
          </View>
          {active ? (
            <IconAction
              icon={reveal ? EyeOffIcon : EyeIcon}
              label={reveal ? `Hide ${title} key` : `Show ${title} key`}
              onPress={() => setReveal((value) => !value)}
            />
          ) : null}
        </View>

        <Input
          value={draft}
          onChangeText={setDraft}
          placeholder={placeholder}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={`${title} API key`}
        />
        <Button
          label={`Save my ${title} key`}
          disabled={!draft.trim()}
          onPress={() => {
            void onSave(draft).then(() => {
              setDraft('');
              flash(`${title} key saved.`);
            });
          }}
        />
        {own ? (
          <Button
            label={builtIn ? 'Reset to default' : 'Remove my key'}
            variant="secondary"
            onPress={() => {
              void onReset().then(() => {
                setReveal(false);
                flash(builtIn ? `${title} key reset to the built-in key.` : `${title} key removed.`);
              });
            }}
          />
        ) : null}
        {notice ? <Notice text={notice} tone="info" /> : null}
      </View>
    </ListSection>
  );
}

export default function TmdbScreen() {
  const [tmdb, setTmdb] = useState<{ own: string | null; builtIn: string | null }>({ own: null, builtIn: null });
  const [omdb, setOmdb] = useState<{ own: string | null; builtIn: string | null }>({ own: null, builtIn: null });

  useFocusEffect(
    useCallback(() => {
      void getPluginManager().then((manager) => {
        setTmdb({ own: getOwnTmdbApiKey(manager.store), builtIn: getBuiltInTmdbApiKey() });
        setOmdb({ own: getOwnOmdbApiKey(manager.store), builtIn: getBuiltInOmdbApiKey() });
      });
    }, []),
  );

  const saveTmdb = async (key: string) => {
    setTmdbApiKey((await getPluginManager()).store, key);
    // Pages fetched with the old key, or failed for lack of one, are asked for again.
    void queryClient.resetQueries();
    setTmdb((current) => ({ ...current, own: key.trim() || null }));
  };

  const saveOmdb = async (key: string) => {
    setOmdbApiKey((await getPluginManager()).store, key);
    void queryClient.invalidateQueries({ queryKey: ['catalog', 'omdbRatings'] });
    setOmdb((current) => ({ ...current, own: key.trim() || null }));
  };

  return (
    <Screen title="API keys">
      <SettingsPage>
        <KeySection
          title="TMDB"
          footer="Used for Home, search and episode lists. The built-in key is used until you add your own. Nuvio plugins can read this key."
          placeholder="Your TMDB v3 key or v4 read token"
          own={tmdb.own}
          builtIn={tmdb.builtIn}
          onSave={saveTmdb}
          onReset={() => saveTmdb('')}
        />

        <KeySection
          title="OMDb"
          footer="Used for IMDb, Rotten Tomatoes and Metacritic ratings on details pages. Separate multiple keys with commas for automatic fallback."
          placeholder="Your OMDb key(s), e.g. key1,key2"
          own={omdb.own}
          builtIn={omdb.builtIn}
          onSave={saveOmdb}
          onReset={() => saveOmdb('')}
        />
      </SettingsPage>
    </Screen>
  );
}
