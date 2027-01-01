import { Image } from 'expo-image';
import { type ReactNode, useState } from 'react';
import { PixelRatio, Text, View } from 'react-native';

import type { Card } from '@/shared/services/providers/card';
import type { testSummary } from '@/shared/services/providers/test-store';
import { Pressable } from '@/shared/ui/pressable';

const ICON = 44;
/** The icon's width in device pixels, for hosts that serve several sizes. */
export const iconPixels = PixelRatio.getPixelSizeForLayoutSize(ICON);

type Props = {
  card: Card;
  test?: ReturnType<typeof testSummary>;
  /** Opens it; without one only the trailing actions respond. */
  onPress?: () => void;
  /** Trailing actions. */
  children?: ReactNode;
};

/** The row of everything that gives content: plugin, extension, installable entry or add-on. */
export function ExtensionCard({ card, test, onPress, children }: Props) {
  // Remembered by address, as a list reuses rows.
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <View className="flex-row items-center gap-3 rounded-2xl border border-border p-3">
      <Pressable
        disabled={!onPress}
        onPress={onPress}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={onPress ? `Open ${card.name}` : undefined}
        className="flex-1 flex-row items-center gap-3 active:opacity-60"
      >
        <View
          style={{ width: ICON, height: ICON }}
          className="items-center justify-center overflow-hidden rounded-xl bg-foreground/10"
        >
          {card.icon && card.icon !== broken ? (
            <Image
              source={card.icon}
              contentFit="contain"
              accessible={false}
              onError={() => setBroken(card.icon)}
              style={{ width: ICON, height: ICON }}
            />
          ) : (
            <Text className="font-t3-bold text-lg text-foreground-muted">{Array.from(card.name)[0]?.toUpperCase()}</Text>
          )}
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-base font-t3-bold text-foreground" numberOfLines={2}>
            {card.name}
          </Text>
          <Text className="font-t3-regular text-xs text-foreground-muted" numberOfLines={2}>
            {card.meta}
          </Text>
          {card.offers ? (
            <Text className="font-t3-regular text-xs text-foreground-muted" numberOfLines={2}>
              {card.offers}
            </Text>
          ) : null}
          {test ? (
            <Text
              className={`font-t3-medium text-xs ${test.tone === 'bad' ? 'text-danger-foreground' : test.tone === 'good' ? 'text-primary-text' : 'text-foreground-muted'}`}
            >
              {test.text}
            </Text>
          ) : null}
          {card.error ? (
            <Text className="font-t3-medium text-xs text-danger-foreground" numberOfLines={2}>
              {card.error}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {children}
    </View>
  );
}
