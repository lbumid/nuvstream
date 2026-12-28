import { useEffect } from 'react';
import type { DimensionValue } from 'react-native';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

/** A pulsing placeholder block. */
export function Skeleton({
  width,
  height,
  className = 'rounded-md',
}: {
  width?: DimensionValue;
  height?: DimensionValue;
  className?: string;
}) {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    opacity.set(reducedMotion ? 0.7 : withRepeat(withTiming(0.4, { duration: 800 }), -1, true));
  }, [reducedMotion, opacity]);

  const animated = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return (
    <Animated.View
      accessibilityRole="progressbar"
      accessibilityLabel="Loading content"
      style={[{ width, height }, animated]}
    >
      <View className={`h-full w-full bg-grouped-card ${className}`} />
    </Animated.View>
  );
}
