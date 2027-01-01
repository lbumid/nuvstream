import { type Ref, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';

import { SunIcon, VolumeIcon, VolumeOffIcon } from '@/shared/ui/icons';

const HEIGHT = 140;
const LINGER_MS = 700;

export type LevelBarHandle = {
  show(kind: 'brightness' | 'volume', level: number): void;
  /** Fades the bar out once the finger has lifted. */
  release(): void;
};

/**
 * The brightness or volume bar beside the finger. It is moved through its ref, so a swipe does not
 * redraw the whole player.
 */
export function LevelBar({ ref, left, right }: { ref: Ref<LevelBarHandle>; left: number; right: number }) {
  const [shown, setShown] = useState<{ kind: 'brightness' | 'volume'; percent: number } | null>(null);
  const level = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const visible = useRef(false);

  useEffect(() => () => clearTimeout(timer.current), []);

  useImperativeHandle(ref, () => ({
    show(kind, value) {
      clearTimeout(timer.current);
      const percent = Math.round(value * 100);
      setShown((old) => (old?.kind === kind && old.percent === percent ? old : { kind, percent }));
      if (visible.current) {
        // A short glide hides the gaps between touch events.
        Animated.timing(level, { toValue: value, duration: 60, useNativeDriver: true }).start();
      } else {
        visible.current = true;
        level.setValue(value);
        Animated.timing(opacity, { toValue: 1, duration: 100, useNativeDriver: true }).start();
      }
    },
    release() {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        visible.current = false;
        Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start();
      }, LINGER_MS);
    },
  }), [level, opacity]);

  const brightness = shown?.kind === 'brightness';
  const LevelIcon = brightness ? SunIcon : shown?.percent === 0 ? VolumeOffIcon : VolumeIcon;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          opacity,
          justifyContent: 'center',
          alignItems: brightness ? 'flex-start' : 'flex-end',
          paddingLeft: left + 28,
          paddingRight: right + 28,
        },
      ]}
    >
      {shown ? (
        <View className="w-12 items-center gap-2 rounded-full bg-black/70 py-3">
          <Text className="font-t3-bold text-xs text-white">{shown.percent}</Text>
          <View className="w-1.5 overflow-hidden rounded-full bg-white/30" style={{ height: HEIGHT }}>
            <Animated.View
              style={{
                height: HEIGHT,
                borderRadius: 999,
                backgroundColor: '#ffffff',
                transform: [{ translateY: level.interpolate({ inputRange: [0, 1], outputRange: [HEIGHT, 0], extrapolate: 'clamp' }) }],
              }}
            />
          </View>
          <LevelIcon size={18} color="#ffffff" />
        </View>
      ) : null}
    </Animated.View>
  );
}
