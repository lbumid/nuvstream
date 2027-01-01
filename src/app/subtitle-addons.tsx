import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { View } from 'react-native';

import { AddonError, fillAddonManifests, readAddon } from '@/shared/services/addons/load';
import { addonOffers } from '@/shared/services/addons/manifest';
import { type Addon, listAddons, removeAddon, saveAddon, updateAddon } from '@/shared/services/addons/store';
import { addonHost } from '@/shared/services/addons/url';
import { hasSubtitles, OPENSUBTITLES } from '@/shared/services/player/subtitle-addons';
import type { PluginStore } from '@/shared/services/plugins/database';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { Button, Input, Notice } from '@/shared/ui/controls';
import { ListSection, ListToggleRow, SettingsPage } from '@/shared/ui/list';
import { Screen } from '@/shared/ui/screen';

export default function SubtitleAddonsScreen() {
  const [addons, setAddons] = useState<Addon[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = useCallback(async (edit?: (store: PluginStore) => void) => {
    const { store } = await getPluginManager();
    edit?.(store);
    setAddons(listAddons(store).filter(hasSubtitles));
    return store;
  }, []);

  useFocusEffect(
    useCallback(() => {
      void change().then(async (store) => {
        if (await fillAddonManifests(store)) await change();
      });
    }, [change]),
  );

  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      const { addon, manifest } = await readAddon(text);
      if (!addonOffers(manifest, 'subtitles')) throw new AddonError('This add-on has no subtitles.');
      await change((store) => saveAddon(store, addon));
      setText('');
    } catch (err) {
      setError(err instanceof AddonError ? err.message : 'The add-on could not be added.');
    } finally {
      setBusy(false);
    }
  };
  const others = addons.filter((addon) => addon.manifestUrl !== OPENSUBTITLES.manifestUrl);

  return (
    <Screen title="Subtitle add-ons">
      <SettingsPage>
        <ListSection footer="Their subtitles are listed in the player next to the source's own. Add-ons are sent the IMDb id and episode number of what you play. Remove add-ons under Extensions.">
          <ListToggleRow
            label={OPENSUBTITLES.name}
            description="Subtitles in many languages."
            value={addons.some((addon) => addon.manifestUrl === OPENSUBTITLES.manifestUrl && addon.enabled)}
            onValueChange={(on) =>
              void change((store) =>
                on ? saveAddon(store, OPENSUBTITLES) : removeAddon(store, OPENSUBTITLES.manifestUrl),
              )
            }
          />
          {others.map((addon) => (
            <ListToggleRow
              key={addon.id}
              label={addon.name}
              description={addonHost(addon.manifestUrl)}
              value={addon.enabled}
              onValueChange={(enabled) => void change((store) => updateAddon(store, addon.manifestUrl, { enabled }))}
            />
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
