import { setVideoCacheSizeAsync } from 'expo-video';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { LANGUAGE_NAMES } from '@/shared/services/player/languages';
import { ENGINES, NIGHT_MODES, type PlayerPreferences } from '@/shared/services/player/preferences';
import { QUALITY_OPTIONS } from '@/shared/services/player/stream-selector';
import { usePreferences } from '@/shared/services/player/use-preferences';
import { Choices, Input } from '@/shared/ui/controls';
import { LanguageSheet } from '@/shared/ui/language-sheet';
import { ListRow, ListSection, ListToggleRow, SettingsPage } from '@/shared/ui/list';
import { Screen } from '@/shared/ui/screen';
import { toast } from '@/shared/ui/toast';

const HOLD_SPEEDS = [1.5, 2, 2.5, 3];
const CHANNELS = [[0, 'Automatic'], [2, 'Stereo'], [6, '5.1']] as const;
const BUFFERS = [[10, '10 s'], [20, '20 s'], [60, '1 min'], [120, '2 min']] as const;
const CACHES = [[0, 'Off'], [256, '256 MB'], [1024, '1 GB'], [2048, '2 GB']] as const;
const LANGUAGES = LANGUAGE_NAMES.map((name) => [name, name] as const);

export default function PlayerSettingsScreen() {
  const [preferences, update] = usePreferences();
  /** The language list that is open. */
  const [picking, setPicking] = useState<'secondAudio' | 'secondSubtitle' | null>(null);
  const toggle = (key: keyof PlayerPreferences, label: string, description?: string) => (
    <ListToggleRow label={label} description={description} value={Boolean(preferences[key])} onValueChange={(value) => update({ [key]: value })} />
  );
  const language = (key: 'secondAudio' | 'secondSubtitle', label: string) => (
    <ListRow label={label} description={preferences[key] || 'None'} onPress={() => setPicking(key)} />
  );
  const setCache = (cacheMb: number) => {
    // The size can only change while no video is loaded.
    void setVideoCacheSizeAsync(cacheMb * 1024 * 1024)
      .then(() => update({ cacheMb }))
      .catch(() => toast('Close the playing video first'));
  };

  return (
    <Screen title="Player">
      <SettingsPage>
        <ListSection title="Screens">
          {toggle('loadingScreen', 'Loading screen', 'Backdrop and logo until the video starts.')}
          {toggle('pauseScreen', 'Pause screen', 'What you are watching, after five seconds on pause.')}
          {toggle('parentalGuide', 'Parental guide', 'Content warnings when playback starts.')}
        </ListSection>
        <ListSection title="Gestures">
          {toggle('gestures', 'Touch gestures', 'Swipe to seek or set volume and brightness, double tap to skip, hold to speed up.')}
          <ListRow
            label="Hold speed"
            description={`${preferences.holdSpeed}x`}
            onPress={() => update({ holdSpeed: HOLD_SPEEDS[(HOLD_SPEEDS.indexOf(preferences.holdSpeed) + 1) % HOLD_SPEEDS.length] })}
          />
          {toggle('rememberBrightness', 'Remember brightness', 'Start each video as bright as the last one.')}
        </ListSection>
        <ListSection title="Intros and episodes" footer="Skip times come from IntroDB, the video's chapters and, for anime, AniSkip. Anime-Skip needs a client id from anime-skip.com.">
          {toggle('skipButton', 'Skip intro button')}
          {toggle('autoSkip', 'Skip automatically', 'Intros, recaps and outros.')}
          {toggle('animeSkip', 'Anime skip times')}
          {preferences.animeSkip ? (
            <View className="px-4 pb-3">
              <Input
                key={preferences.animeSkipClientId}
                defaultValue={preferences.animeSkipClientId}
                onEndEditing={(event) => update({ animeSkipClientId: event.nativeEvent.text.trim() })}
                placeholder="Anime-Skip client id (optional)"
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Anime-Skip client id"
              />
            </View>
          ) : null}
          {toggle('autoPlayNext', 'Play the next episode automatically')}
          {toggle('stillWatching', 'Ask if you are still watching', 'After three episodes played on their own.')}
        </ListSection>
        <ListSection title="Languages" footer="Used when a video lacks the language you last picked in the player.">
          {language('secondAudio', 'Second audio language')}
          {language('secondSubtitle', 'Second subtitle language')}
        </ListSection>
        <ListSection title="Subtitles">
          {toggle('styledSubtitles', 'Styled subtitles', 'Show ASS and SSA subtitles with their own fonts, colors and positions.')}
          {toggle('hideSdh', 'Hide sound descriptions', 'Leave out [door slams] and speaker names.')}
          <ListRow label="Subtitle add-ons" description="Find subtitles that a source does not have." onPress={() => router.push('/subtitle-addons')} />
        </ListSection>
        <ListSection title="Sound" footer="The delay is set in the player's audio panel.">
          <View className="gap-4 p-4">
            <Choices label="Night mode" options={NIGHT_MODES} value={preferences.nightMode} onChange={(nightMode) => update({ nightMode })} />
            <Choices label="Surround sound" options={CHANNELS} value={preferences.channels} onChange={(channels) => update({ channels })} />
          </View>
        </ListSection>
        <ListSection title="Playback" footer="Automatic plays with ExoPlayer, and with MPV what that cannot. MPV has no picture-in-picture.">
          {toggle(
            'showProviderPicker',
            'Show provider picker on play',
            'Choose a source from the provider list before opening the player.',
          )}
          {toggle(
            'autoLowerQualityOnBuffer',
            'Change resolution on buffering',
            'After 5 seconds of buffering, try a faster server with the same quality, then lower resolution if needed.',
          )}
          <View className="gap-4 p-4">
            <Choices
              label="Preferred stream quality"
              options={QUALITY_OPTIONS}
              value={preferences.preferredQuality}
              onChange={(preferredQuality) => update({ preferredQuality })}
            />
            <Choices label="Player engine" options={ENGINES} value={preferences.engine} onChange={(engine) => update({ engine })} />
            <Choices label="Load ahead" options={BUFFERS} value={preferences.bufferSeconds} onChange={(bufferSeconds) => update({ bufferSeconds })} />
            <Choices label="Keep watched video on the phone" options={CACHES} value={preferences.cacheMb} onChange={setCache} />
          </View>
        </ListSection>
      </SettingsPage>
      {picking ? (
        <LanguageSheet
          title={picking === 'secondAudio' ? 'Second audio language' : 'Second subtitle language'}
          emptyLabel="None"
          options={LANGUAGES}
          selected={preferences[picking] ? [preferences[picking]] : []}
          onChange={([name]) => update({ [picking]: name ?? '' })}
          onClose={() => setPicking(null)}
        />
      ) : null}
    </Screen>
  );
}
