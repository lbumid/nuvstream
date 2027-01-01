import { Slider } from '@expo/ui/jetpack-compose';
import { fillMaxWidth } from '@expo/ui/jetpack-compose/modifiers';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';

import {
  ACCENT_PRESETS,
  normalizeHex,
  THEME_PALETTES,
  type ThemeId,
  THEMES,
  useAppTheme,
  useColors,
} from '@/shared/theme/index';
import { type FontId, MAX_TEXT_SIZE, MIN_TEXT_SIZE } from '@/shared/theme/typography';
import { PromptDialog } from '@/shared/ui/dialogs';
import { haptic } from '@/shared/ui/haptics';
import { CheckIcon, LayersIcon, PaletteIcon } from '@/shared/ui/icons';
import { ListRow, ListSection, SettingsPage } from '@/shared/ui/list';
import { NativeHost } from '@/shared/ui/native-host';
import { Screen } from '@/shared/ui/screen';
import { Pressable } from '@/shared/ui/pressable';

const FONTS: [FontId, string, string][] = [
  ['dm-sans', 'DM Sans', ''],
  ['system', 'System', 'Roboto'],
];

function ThemePreviewCard({ id, label }: { id: ThemeId; label: string }) {
  const theme = useAppTheme();
  const palette = THEME_PALETTES[id];
  const selected = theme.theme === id;
  const barColor = palette.appearance === 'light' ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.18)';
  const barDim = palette.appearance === 'light' ? 'rgba(15,23,42,0.09)' : 'rgba(255,255,255,0.10)';

  return (
    <Pressable
      onPress={() => theme.setTheme(id)}
      accessibilityRole="radio"
      accessibilityLabel={`${label} theme`}
      accessibilityState={{ checked: selected }}
      className="flex-1 items-center gap-2 active:opacity-85"
    >
      <View
        style={{
          width: '100%',
          aspectRatio: 0.92,
          borderRadius: 16,
          backgroundColor: palette.card,
          borderWidth: selected ? 2 : 1,
          borderColor: selected ? theme.accent : palette.border,
          padding: 10,
          justifyContent: 'space-between',
        }}
      >
        <View className="gap-2 pt-0.5">
          <View style={{ height: 6, width: '68%', borderRadius: 3, backgroundColor: barColor }} />
          <View style={{ height: 6, width: '88%', borderRadius: 3, backgroundColor: barDim }} />
        </View>
        <View style={{ height: 10, width: '62%', borderRadius: 5, backgroundColor: theme.accent }} />
      </View>
      <Text
        numberOfLines={1}
        className={`text-xs ${selected ? 'font-t3-bold text-foreground' : 'font-t3-medium text-foreground-muted'}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function AccentPicker() {
  const theme = useAppTheme();
  const colors = useColors();
  const [hexOpen, setHexOpen] = useState(false);

  return (
    <View className="gap-2.5">
      <Text className="px-1 font-t3-bold text-[11px] uppercase tracking-wider text-foreground-muted">Accent</Text>
      <View className="flex-row items-center gap-2">
        <View className="flex-1 flex-row items-center justify-between gap-1.5">
          {ACCENT_PRESETS.map((swatch) => {
            const selected = theme.accent.toUpperCase() === swatch.toUpperCase();
            return (
              <Pressable
                key={swatch}
                onPress={() => theme.setAccent(swatch)}
                accessibilityRole="radio"
                accessibilityLabel={`Accent color ${swatch}`}
                accessibilityState={{ checked: selected }}
                hitSlop={4}
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  padding: 3,
                  borderWidth: 2,
                  borderColor: selected ? swatch : 'transparent',
                }}
              >
                <View
                  style={{
                    flex: 1,
                    borderRadius: 16,
                    backgroundColor: swatch,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                />
              </Pressable>
            );
          })}
        </View>
        <Pressable
          onPress={() => setHexOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Custom accent hex color, currently ${theme.accent}`}
          className="flex-row items-center gap-1.5 rounded-full border border-border bg-card px-3 py-2 active:opacity-80"
        >
          <PaletteIcon size={14} color={colors.muted} />
          <Text className="font-t3-bold text-xs text-foreground">{theme.accent}</Text>
        </Pressable>
      </View>

      <PromptDialog
        visible={hexOpen}
        label="Custom accent hex"
        placeholder="#00E5FF"
        initialValue={theme.accent}
        confirmLabel="Apply"
        onConfirm={(value) => {
          const valid = normalizeHex(value);
          if (valid) theme.setAccent(valid);
        }}
        onClose={() => setHexOpen(false)}
      />
    </View>
  );
}

function TextSection() {
  const theme = useAppTheme();
  const colors = useColors();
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
              if (Math.round(value) !== Math.round(draft.current ?? theme.textSize)) haptic('tick');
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
        <View className="gap-2.5">
          <Text className="px-1 font-t3-bold text-[11px] uppercase tracking-wider text-foreground-muted">Theme</Text>
          <View accessibilityRole="radiogroup" className="flex-row gap-2.5">
            {THEMES.map(([id, label]) => (
              <ThemePreviewCard key={id} id={id} label={label} />
            ))}
          </View>
        </View>

        <AccentPicker />

        <ListSection>
          <ListRow
            icon={LayersIcon}
            label="Navigation bar"
            description="Style, order and visible tabs"
            onPress={() => router.push('/navigation')}
          />
        </ListSection>

        <TextSection />
      </SettingsPage>
    </Screen>
  );
}
