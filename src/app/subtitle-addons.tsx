import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { View } from 'react-native';

import { readSubtitleAddon } from '@/shared/services/player/load-subtitle-addons';
import { getSubtitleAddons, OPENSUBTITLES, saveSubtitleAddons, type SubtitleAddon } from '@/shared/services/player/subtitle-addons';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { Button, Input, Notice } from '@/shared/ui/controls';
import { ListSection, ListToggleRow, SettingsPage } from '@/shared/ui/list';
import { Screen } from '@/shared/ui/screen';

export default function SubtitleAddonsScreen() {
  const [addons, setAddons] = useState<SubtitleAddon[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void getPluginManager().then((m) => setAddons(getSubtitleAddons(m.store)));
    }, []),
  );

  const change = async (edit: (current: SubtitleAddon[]) => SubtitleAddon[]) => {
    const { store } = await getPluginManager();
    const next = edit(getSubtitleAddons(store));
    saveSubtitleAddons(store, next);
    setAddons(next);
  };
  const remove = (url: string) => void change((all) => all.filter((addon) => addon.url !== url));
  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      const found = await readSubtitleAddon(text);
      await change((all) => [...all.filter((addon) => addon.url !== found.url), found]);
      setText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  const others = addons.filter((addon) => addon.url !== OPENSUBTITLES.url);

  return (
    <Screen title="Subtitle add-ons">
      <SettingsPage>
        <ListSection footer="Their subtitles are listed in the player next to the source's own. Add-ons are sent the IMDb id and episode number of what you play.">
          <ListToggleRow
            label={OPENSUBTITLES.name}
            description="Subtitles in many languages."
            value={addons.some((addon) => addon.url === OPENSUBTITLES.url)}
            onValueChange={(on) => (on ? void change((all) => [...all, OPENSUBTITLES]) : remove(OPENSUBTITLES.url))}
          />
          {others.map((addon) => (
            <ListToggleRow key={addon.url} label={addon.name} description={addon.url} value onValueChange={() => remove(addon.url)} />
          ))}
        </ListSection>
        <ListSection title="Add another" footer="Any Stremio add-on that offers subtitles.">
          <View className="gap-3 p-4">
            <Input
              value={text}
              onChangeText={setText}
              placeholder="https://…/manifest.json"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              accessibilityLabel="Add-on address"
            />
            <Button label={busy ? 'Checking…' : 'Add'} disabled={busy || !text.trim()} onPress={() => void add()} />
            {error ? <Notice text={error} /> : null}
          </View>
        </ListSection>
      </SettingsPage>
    </Screen>
  );
}
