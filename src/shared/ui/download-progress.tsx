import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { percent } from '@/shared/services/downloads/library';
import { getDownloadSpeed } from '@/shared/services/downloads/platform';
import { paceText, progressText } from '@/shared/services/downloads/progress';
import type { DownloadRecord } from '@/shared/services/downloads/types';
import { useColors } from '@/shared/theme/index';

/** A bar that glides to its new value, or sweeps while the size is unknown (`value` null). */
export function ProgressBar({ value, active }: { value: number | null; active: boolean }) {
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const filled = useRef(new Animated.Value(value ?? 0)).current;
  const sweep = useRef(new Animated.Value(0)).current;
  const sweeping = value === null && active;

  useEffect(() => {
    if (value === null) return;
    Animated.timing(filled, { toValue: value, duration: 500, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [filled, value]);

  useEffect(() => {
    if (!sweeping) return;
    sweep.setValue(0);
    const loop = Animated.loop(
      Animated.timing(sweep, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [sweep, sweeping]);

  const color = active ? colors.primary : colors.muted;
  return (
    <View
      className="h-2 overflow-hidden rounded-full bg-secondary"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityRole="progressbar"
      accessibilityValue={value === null ? undefined : { min: 0, max: 100, now: Math.round(value * 100) }}
    >
      {width > 0 && (value !== null || sweeping) ? (
        <Animated.View
          style={{
            height: '100%',
            borderRadius: 999,
            backgroundColor: color,
            width: sweeping ? width * 0.35 : width,
            transform: [
              {
                translateX: sweeping
                  ? sweep.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.35, width] })
                  : filled.interpolate({ inputRange: [0, 1], outputRange: [-width, 0], extrapolate: 'clamp' }),
              },
            ],
          }}
        />
      ) : null}
    </View>
  );
}

/** The bar with how much is done, the speed and the time left. */
export function DownloadProgress({ record }: { record: DownloadRecord }) {
  const active = record.status === 'downloading' || record.status === 'queued';
  const pct = percent(record);
  const pace = paceText(record, getDownloadSpeed(record.id));
  return (
    <View className="gap-1.5">
      <ProgressBar value={pct === null ? (record.status === 'downloading' ? null : 0) : pct / 100} active={active} />
      <View className="flex-row justify-between gap-3">
        <Text className="shrink font-t3-medium text-xs text-foreground" numberOfLines={1}>
          {progressText(record)}
        </Text>
        {pace ? <Text className="font-t3-regular text-xs text-foreground-muted">{pace}</Text> : null}
      </View>
    </View>
  );
}

/** A ring around an icon, as on CloudStream's download button. */
export function ProgressRing({ value, size, color, children }: { value: number; size: number; color: string; children: React.ReactNode }) {
  const colors = useColors();
  const stroke = 2.5;
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  const circle = { cx: size / 2, cy: size / 2, r: radius, strokeWidth: stroke, fill: 'none' };
  return (
    <View style={{ width: size, height: size }} className="items-center justify-center">
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle {...circle} stroke={colors.border} />
        <Circle {...circle} stroke={color} strokeLinecap="round" strokeDasharray={length} strokeDashoffset={length * (1 - value)} />
      </Svg>
      {children}
    </View>
  );
}
