// The grouped settings list of the T3 Code mobile app (MIT; see src/shared/theme/T3CODE-LICENSE).
import type { ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColors } from '@/shared/theme/index';
import { Pressable } from '@/shared/ui/pressable';

import { ChevronRightIcon, type Icon } from './icons';
import { useNavBarInset, useNavBarScroll } from './nav-bar-state';
import { ThemedSwitch } from './themed-switch';

/** The scrolling body of a settings page. */
export function SettingsPage({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const navInset = useNavBarInset();
  const onScroll = useNavBarScroll();
  return (
    <ScrollView
      onScroll={onScroll}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerClassName="gap-6 px-5 pt-4"
      contentContainerStyle={{ paddingBottom: (navInset || Math.max(insets.bottom, 18)) + 18 }}
    >
      {children}
    </ScrollView>
  );
}

export function ListSection({ title, footer, children }: { title?: string; footer?: string; children: ReactNode }) {
  return (
    <View className="gap-2">
      {title ? <Text className="px-4 font-t3-medium text-sm text-foreground-muted">{title}</Text> : null}
      <View className="overflow-hidden rounded-[28px] bg-grouped-card">{children}</View>
      {footer ? <Text className="px-4 font-t3-regular text-sm text-foreground-muted">{footer}</Text> : null}
    </View>
  );
}

type RowProps = { icon?: Icon; label: string; description?: string; disabled?: boolean };

function RowLayout({ icon: RowIcon, label, description, disabled, accessory }: RowProps & { accessory?: ReactNode }) {
  const colors = useColors();
  return (
    <View
      className={`flex-row items-center gap-3 px-4 py-3 ${description ? 'min-h-18' : 'min-h-14'} ${disabled ? 'opacity-45' : ''}`}
    >
      {RowIcon ? <RowIcon size={22} color={colors.foreground} /> : null}
      <View className="min-w-0 flex-1 gap-1">
        <Text className="font-t3-regular text-base text-foreground">{label}</Text>
        {description ? <Text className="font-t3-regular text-sm text-foreground-muted">{description}</Text> : null}
      </View>
      {accessory}
    </View>
  );
}

/** A row that opens something. */
export function ListRow({ onPress, ...row }: RowProps & { onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={row.disabled}
      accessibilityRole="button"
      accessibilityLabel={[row.label, row.description].filter(Boolean).join(', ')}
      android_ripple={{ color: colors.subtleStrong }}
    >
      <RowLayout {...row} accessory={<ChevronRightIcon size={20} color={colors.muted} />} />
    </Pressable>
  );
}

export function ListToggleRow({
  value,
  onValueChange,
  ...row
}: RowProps & { value: boolean; onValueChange: (value: boolean) => void }) {
  return (
    <RowLayout
      {...row}
      accessory={
        <ThemedSwitch
          value={value}
          onValueChange={onValueChange}
          disabled={row.disabled}
          accessibilityLabel={row.label}
        />
      }
    />
  );
}
