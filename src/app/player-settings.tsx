import { ListRow, ListSection, ListToggleRow, SettingsPage } from '@/shared/ui/list';
import { Screen } from '@/shared/ui/screen';
import type { PlayerPreferences } from '@/shared/services/player/preferences';
import { usePreferences } from '@/shared/services/player/use-preferences';

const HOLD_SPEEDS = [1.5, 2, 2.5, 3];

export default function PlayerSettingsScreen() {
  const [preferences, update] = usePreferences();
  const toggle = (key: keyof PlayerPreferences, label: string, description?: string) => (
    <ListToggleRow label={label} description={description} value={Boolean(preferences[key])} onValueChange={(value) => update({ [key]: value })} />
  );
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
        </ListSection>
        <ListSection title="Intros and episodes" footer="Skip times come from IntroDB and the video's chapters.">
          {toggle('skipButton', 'Skip intro button')}
          {toggle('autoSkip', 'Skip automatically', 'Intros, recaps and outros.')}
          {toggle('autoPlayNext', 'Play the next episode automatically')}
          {toggle('stillWatching', 'Ask if you are still watching', 'After three episodes played on their own.')}
        </ListSection>
      </SettingsPage>
    </Screen>
  );
}
