import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Extrapolation, interpolate, type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColors } from '@/shared/theme/index';
import { BackButton } from '@/shared/ui/back-button';

export const HEADER_CONTENT_HEIGHT = 56;

type Props = {
  title: string;
  scrollY: SharedValue<number>;
  collapseStart: number;
  collapseEnd: number;
  /** Optional custom center element (e.g. title logo); defaults to `title`. */
  center?: ReactNode;
  /** Optional controls on the right side of the bar. */
  right?: ReactNode;
};

/**
 * Sticky transparent header matching the content details page:
 * floats over imagery/gradients with a translucent round back button at rest,
 * then fades in the screen background, hairline border, and title on scroll.
 */
export function CollapsibleHeader({ title, scrollY, collapseStart, collapseEnd, center, right }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const headerHeight = insets.top + HEADER_CONTENT_HEIGHT;

  const bgStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [collapseStart, collapseEnd], [0, 1], Extrapolation.CLAMP),
  }));

  const titleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [collapseStart + 12, collapseEnd], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(scrollY.value, [collapseStart + 12, collapseEnd], [10, 0], Extrapolation.CLAMP) },
      { scale: interpolate(scrollY.value, [collapseStart + 12, collapseEnd], [0.94, 1], Extrapolation.CLAMP) },
    ],
  }));

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: headerHeight }}>
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: colors.screen, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
          bgStyle,
        ]}
      />
      <View
        pointerEvents="box-none"
        className="flex-row items-center justify-between px-4"
        style={{ marginTop: insets.top, height: HEADER_CONTENT_HEIGHT }}
      >
        <BackButton />
        <Animated.View pointerEvents="none" className="mx-3 flex-1 items-center justify-center" style={titleStyle}>
          {center ?? (
            <Text numberOfLines={1} className="font-t3-bold text-base text-foreground">
              {title}
            </Text>
          )}
        </Animated.View>
        {right ?? <View className="h-10 w-10" />}
      </View>
    </View>
  );
}
