// The theme picker of the T3 Code mobile app (MIT; see src/shared/theme/T3CODE-LICENSE).
import { Slider } from '@expo/ui/jetpack-compose';
import { fillMaxWidth } from '@expo/ui/jetpack-compose/modifiers';
import { useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { CheckIcon, MoonIcon, SunIcon } from '@/shared/ui/icons';
import { ListSection, SettingsPage } from '@/shared/ui/list';
import { NativeHost } from '@/shared/ui/native-host';
import { Screen } from '@/shared/ui/screen';
import {
  type ThemeAppearance,
  type ThemeId,
  type ThemeMode,
  THEMES,
  ThemeScope,
  useAppTheme,
  useColors,
} from '@/shared/theme/index';
import { type FontId, MAX_TEXT_SIZE, MIN_TEXT_SIZE } from '@/shared/theme/typography';

const MODES: [ThemeMode, string][] = [
  ['system', 'System'],
  ['light', 'Light'],
  ['dark', 'Dark'],
];

/** A round swatch of a theme's page, accent and message colors. Rendered inside that theme. */
function Orb() {
  const [screen, primary, bubble] = useCSSVariable([
    '--color-screen',
    '--color-primary',
    '--color-user-bubble',
  ]) as string[];
  return (
    <View
      className="size-14 overflow-hidden rounded-full border border-border"
      style={{
        backgroundColor: screen,
        experimental_backgroundImage: `radial-gradient(circle at 30% 25%, ${primary} 0%, transparent 70%), radial-gradient(circle at 80% 85%, ${bubble} 0%, transparent 75%)`,
      }}
    />
  );
}

/** A miniature of the app. Rendered inside the theme it shows. */
function Preview() {
  return (
    <View className="flex-1 justify-between bg-screen px-1.5 py-2">
      <View className="flex-row items-center gap-1">
        <View className="size-1.5 rounded-full bg-primary" />
        <View className="h-1 flex-1 rounded-full bg-foreground-muted" />
      </View>
      <View className="gap-1">
        <View className="h-1.5 w-[72%] rounded-full bg-grouped-card" />
        <View className="h-1.5 w-[46%] rounded-full bg-grouped-card" />
      </View>
      <View className="items-end gap-1">
        <View className="h-3 w-[78%] rounded-full bg-primary" />
        <View className="h-1 w-[38%] rounded-full bg-foreground-muted" />
      </View>
    </View>
  );
}

function ModeCard({ mode, label }: { mode: ThemeMode; label: string }) {
  const theme = useAppTheme();
  const selected = theme.mode === mode;
  const shown: ThemeAppearance[] = mode === 'system' ? ['light', 'dark'] : [mode];
  return (
    <Pressable
      onPress={() => theme.setMode(mode)}
      accessibilityRole="radio"
      accessibilityLabel={`${label} appearance`}
      accessibilityState={{ checked: selected }}
      className={`min-w-0 flex-1 gap-2 rounded-[24px] p-2 ${selected ? 'border-2 border-primary bg-subtle' : 'border border-border bg-grouped-card'}`}
    >
      <View className="h-24 w-14 flex-row self-center overflow-hidden rounded-[14px] border border-border">
        {shown.map((appearance) => (
          <ThemeScope key={appearance} id={theme[appearance]} appearance={appearance}>
            <Preview />
          </ThemeScope>
        ))}
      </View>
      <Text
        className={`text-center text-base ${selected ? 'font-t3-bold text-foreground' : 'font-t3-regular text-foreground-muted'}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** Tapping the card uses the theme for both; tapping an orb uses it for light or dark only. */
function ThemeCard({ id, label }: { id: ThemeId; label: string }) {
  const theme = useAppTheme();
  const colors = useColors();

  const choice = (appearance: ThemeAppearance) => {
    const selected = theme[appearance] === id;
    return (
      <Pressable
        onPress={() => theme.setTheme(id, appearance)}
        accessibilityRole="button"
        accessibilityLabel={`${label} ${appearance} theme`}
        accessibilityState={{ selected }}
        className={`size-[66px] items-center justify-center rounded-full border-[3px] ${selected ? 'border-primary' : 'border-transparent'}`}
      >
        <ThemeScope id={id} appearance={appearance}>
          <Orb />
        </ThemeScope>
        {selected ? (
          <View className="absolute -bottom-0.5 -right-0.5 size-5 items-center justify-center rounded-full border border-border bg-card">
            {appearance === 'light' ? (
              <SunIcon size={12} color={colors.foreground} />
            ) : (
              <MoonIcon size={12} color={colors.foreground} />
            )}
          </View>
        ) : null}
      </Pressable>
    );
  };

  return (
    <View className="min-w-36 flex-1 basis-[47%] gap-3 rounded-[24px] border border-border bg-grouped-card px-2 py-4">
      <Pressable
        onPress={() => theme.setTheme(id)}
        accessibilityRole="button"
        accessibilityLabel={`${label} theme`}
        accessibilityHint="Sets both light and dark appearances"
        android_ripple={{ color: colors.subtleStrong }}
        className="absolute inset-0 rounded-[24px]"
      />
      <View className="flex-row items-center justify-center gap-2 py-1" pointerEvents="box-none">
        {choice('light')}
        {choice('dark')}
      </View>
      <Text className="px-1 font-t3-medium text-lg text-foreground" numberOfLines={1} pointerEvents="none">
        {label}
      </Text>
    </View>
  );
}

const FONTS: [FontId, string, string][] = [
  ['dm-sans', 'DM Sans', ''],
  ['system', 'System', 'Roboto'],
];

function TextSection() {
  const theme = useAppTheme();
  const colors = useColors();
  // The value of the drag in progress; null between drags.
  const draft = useRef<number | null>(null);

  return (
    <ListSection title="Text">
      <View className="gap-1 p-4">
        <Text className="font-t3-bold text-lg text-foreground">The quick brown fox</Text>
        <Text className="font-t3-regular text-sm text-foreground-muted">jumps over the lazy dog.</Text>
      </View>
      <View className="gap-2 px-4 pb-2">
        <View className="flex-row justify-between">
          <Text className="font-t3-regular text-base text-foreground">Text size</Text>
          <Text className="font-t3-regular text-sm text-foreground-muted">{`${theme.textSize} pt`}</Text>
        </View>
        <NativeHost style={{ height: 48, width: '100%' }}>
          <Slider
            min={MIN_TEXT_SIZE}
            max={MAX_TEXT_SIZE}
            value={theme.textSize}
            steps={MAX_TEXT_SIZE - MIN_TEXT_SIZE - 1}
            modifiers={[fillMaxWidth()]}
            colors={{
              thumbColor: colors.primary,
              activeTrackColor: colors.primary,
              inactiveTrackColor: colors.subtleStrong,
            }}
            onValueChange={(value) => {
              draft.current = value;
            }}
            onValueChangeFinished={() => {
              if (draft.current !== null) theme.setTextSize(draft.current);
              draft.current = null;
            }}
          />
        </NativeHost>
      </View>
      {FONTS.map(([id, label, detail]) => (
        <Pressable
          key={id}
          onPress={() => theme.setFont(id)}
          accessibilityRole="radio"
          accessibilityState={{ checked: theme.font === id }}
          android_ripple={{ color: colors.subtleStrong }}
          className="min-h-14 flex-row items-center gap-3 px-4 py-3"
        >
          <Text className="flex-1 font-t3-regular text-base text-foreground">{label}</Text>
          <Text className="font-t3-regular text-sm text-foreground-muted">{detail}</Text>
          <View className="size-5">{theme.font === id ? <CheckIcon size={20} color={colors.primary} /> : null}</View>
        </Pressable>
      ))}
    </ListSection>
  );
}

export default function AppearanceScreen() {
  return (
    <Screen title="Appearance">
      <SettingsPage>
        <View className="gap-2">
          <Text className="px-2 font-t3-medium text-sm text-foreground-muted">Color scheme</Text>
          <View accessibilityRole="radiogroup" className="flex-row gap-2">
            {MODES.map(([mode, label]) => (
              <ModeCard key={mode} mode={mode} label={label} />
            ))}
          </View>
        </View>
        <View className="gap-3">
          <Text className="px-2 font-t3-medium text-sm text-foreground-muted">Themes</Text>
          <View className="flex-row flex-wrap gap-3">
            {THEMES.map(([id, label]) => (
              <ThemeCard key={id} id={id} label={label} />
            ))}
          </View>
        </View>
        <TextSection />
      </SettingsPage>
    </Screen>
  );
}
