import { Slider } from '@expo/ui/jetpack-compose';
import { fillMaxWidth } from '@expo/ui/jetpack-compose/modifiers';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';

import { getDownloadManager } from '@/shared/services/downloads/platform';
import {
  DEFAULT_DOWNLOAD_PREFERENCES,
  type DownloadPreferences,
  getDownloadPreferences,
  MAX_COUNT,
  saveDownloadPreferences,
} from '@/shared/services/downloads/preferences';
import {
  type ContentPreferences,
  DEFAULT_CONTENT_PREFERENCES,
  getContentPreferences,
  saveContentPreferences,
} from '@/shared/services/plugins/content-preferences';
import { languageName } from '@/shared/services/player/languages';
import { splitLanguages } from '@/shared/services/plugins/languages';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { invalidateSourceCache } from '@/shared/services/sources/use-source-cache';
import { setLayout, useLayoutStore } from '@/shared/state/use-layout-store';
import { useColors } from '@/shared/theme/index';
import { haptic } from '@/shared/ui/haptics';
import { LanguageSheet } from '@/shared/ui/language-sheet';
import { ListRow, ListSection, ListToggleRow, SettingsPage } from '@/shared/ui/list';
import { NativeHost } from '@/shared/ui/native-host';
import { Screen } from '@/shared/ui/screen';
import { toast } from '@/shared/ui/toast';

/** A count from 1 to the most allowed, saved when the finger lifts. */
function CountSlider({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const colors = useColors();
  const [dragged, setDragged] = useState<number | null>(null);
  const latest = useRef<number | null>(null);
  const shown = dragged ?? value;

  return (
    <View className="gap-2">
      <View className="flex-row justify-between">
        <Text className="font-t3-regular text-base text-foreground">{label}</Text>
        <Text className="font-t3-regular text-sm text-foreground-muted">{shown}</Text>
      </View>
      <NativeHost style={{ height: 48, width: '100%' }}>
        <Slider
          min={1}
          max={MAX_COUNT}
          value={shown}
          steps={MAX_COUNT - 2}
          modifiers={[fillMaxWidth()]}
          colors={{ thumbColor: colors.primary, activeTrackColor: colors.primary, inactiveTrackColor: colors.subtleStrong }}
          onValueChange={(next) => {
            const rounded = Math.round(next);
            // A tick on each whole step, not on every pixel of the drag.
            if (rounded !== shown) haptic('tick');
            latest.current = rounded;
            setDragged(rounded);
          }}
          onValueChangeFinished={() => {
            if (latest.current !== null) onChange(latest.current);
            latest.current = null;
            setDragged(null);
          }}
        />
      </NativeHost>
    </View>
  );
}

export default function GeneralScreen() {
  const [content, setContent] = useState<ContentPreferences>(DEFAULT_CONTENT_PREFERENCES);
  const [downloads, setDownloads] = useState<DownloadPreferences>(DEFAULT_DOWNLOAD_PREFERENCES);
  /** The languages the added repositories offer. */
  const [offered, setOffered] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const hapticFeedback = useLayoutStore((s) => s.hapticFeedback);

  useFocusEffect(
    useCallback(() => {
      void getPluginManager().then((manager) => {
        setContent(getContentPreferences(manager.store));
        setDownloads(getDownloadPreferences(manager.store));
        const codes = manager.listCatalogPlugins().flatMap((p) => splitLanguages(p.language));
        setOffered([...new Set(codes.map((code) => code.toLowerCase()))].filter((c) => c !== 'multi' && c !== 'all'));
      });
    }, []),
  );

  const changeContent = async (change: Partial<ContentPreferences>) => {
    setContent(saveContentPreferences((await getPluginManager()).store, change));
    invalidateSourceCache();
  };

  const changeDownloads = async (change: Partial<DownloadPreferences>) => {
    setDownloads(saveDownloadPreferences((await getPluginManager()).store, change));
    // Waiting downloads start at once when more may run.
    (await getDownloadManager()).fill();
  };

  // A chosen language stays listed after its repository is removed, so it can still be switched off.
  const languages = [...new Set([...offered, ...content.languages])].sort((a, b) =>
    languageName(a).localeCompare(languageName(b)),
  );
  const chosen = content.languages.map(languageName);
  const summary =
    chosen.length === 0 ? 'All languages' : chosen.length > 3 ? `${chosen.slice(0, 3).join(', ')} +${chosen.length - 3}` : chosen.join(', ');

  return (
    <Screen title="General">
      <SettingsPage>
        <ListSection title="Feedback" footer="Short vibrations on taps, switches and slider steps.">
          <ListToggleRow
            label="Haptic feedback"
            description="Vibrate when you press, toggle or slide."
            value={hapticFeedback}
            onValueChange={(next) => setLayout({ hapticFeedback: next })}
          />
        </ListSection>

        <ListSection
          title="Language"
          footer={
            languages.length === 0
              ? 'Add a repository to choose languages.'
              : 'Limits which extensions are offered and searched on Home and in search.'
          }
        >
          <ListRow label="Extension languages" description={summary} disabled={languages.length === 0} onPress={() => setPicking(true)} />
        </ListSection>

        <ListSection title="Content">
          <ListToggleRow
            label="Enable NSFW extensions"
            description="Offer and search 18+ extensions."
            value={content.nsfw}
            onValueChange={(nsfw) => void changeContent({ nsfw })}
          />
          <ListToggleRow
            label="Auto-disable verification providers"
            description="Skip and disable providers that ask for robot or Cloudflare verification."
            value={content.autoDisableBotVerification}
            onValueChange={(autoDisableBotVerification) => void changeContent({ autoDisableBotVerification })}
          />
        </ListSection>

        <ListSection title="Downloads" footer="Connections apply to HLS and DASH streams. A plain video file always uses one.">
          <View className="gap-4 p-4">
            <CountSlider label="Parallel downloads" value={downloads.parallel} onChange={(parallel) => void changeDownloads({ parallel })} />
            <CountSlider
              label="Concurrent connections"
              value={downloads.connections}
              onChange={(connections) => void changeDownloads({ connections })}
            />
          </View>
          {Platform.OS === 'android' ? (
            <ListRow
              label="Battery optimization"
              description="Let downloads keep running with the screen off."
              onPress={() =>
                void Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS').catch(() =>
                  toast('Open Battery in the phone settings'),
                )
              }
            />
          ) : null}
        </ListSection>
      </SettingsPage>
      {picking ? (
        <LanguageSheet
          title="Extension languages"
          emptyLabel="All languages"
          multiple
          options={languages.map((code) => [code, languageName(code)] as const)}
          selected={content.languages}
          onChange={(next) => void changeContent({ languages: next })}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </Screen>
  );
}
