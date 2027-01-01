import { Image } from 'expo-image';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { Pressable } from '@/shared/ui/pressable';

const FALLBACK_COLORS = ['#4f2d4b', '#1f4e56', '#6b3e26', '#2b3a67', '#3f4b18'];
const SWIPE_THRESHOLD = 20;

/** A deck of up to three overlapping vertical poster thumbnails for a list card. */
export function StackedPosters({
  posters,
  seed = 0,
  scale = 1,
  interactive = false,
}: {
  posters: (string | null | undefined)[];
  seed?: number;
  /** Multiplies every size, for a bigger deck. */
  scale?: number;
  /** When true, tapping or swiping horizontally cycles through the list's posters. */
  interactive?: boolean;
}) {
  const valid = posters.filter((p): p is string => typeof p === 'string' && p.length > 0);
  const canSwap = interactive && valid.length > 1;
  const [offset, setOffset] = useState(0);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);

  const cycle = (step: number) => {
    if (!canSwap) return;
    setOffset((prev) => (prev + step + valid.length) % valid.length);
  };

  // Draw back-to-front so the first item in the active rotation sits on top.
  const slots = [
    { idx: 2, left: 0, width: 50, height: 74, top: 7, overlay: 0.42 },
    { idx: 1, left: 11, width: 54, height: 81, top: 3.5, overlay: 0.22 },
    { idx: 0, left: 22, width: 58, height: 88, top: 0, overlay: 0 },
  ];

  const activeIndex = valid.length > 0 ? offset % valid.length : 0;

  const deck = (
    <View style={{ width: 80 * scale, height: 88 * scale }}>
      {slots.map((slot) => {
        const raw =
          canSwap || valid.length > 0
            ? slot.idx < valid.length
              ? valid[(activeIndex + slot.idx) % valid.length]
              : null
            : posters[slot.idx];
        const uri = tmdbImageUrl(raw, scale >= 1.2 ? 'w342' : 'w185');
        const bg = FALLBACK_COLORS[Math.abs(seed + activeIndex + slot.idx) % FALLBACK_COLORS.length]!;
        return (
          <View
            key={slot.idx}
            style={{
              position: 'absolute',
              left: slot.left * scale,
              top: slot.top * scale,
              width: slot.width * scale,
              height: slot.height * scale,
              borderRadius: 10 * scale,
              overflow: 'hidden',
              backgroundColor: bg,
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.12)',
              zIndex: 3 - slot.idx,
            }}
          >
            {uri ? <Image source={uri} contentFit="cover" transition={180} style={StyleSheet.absoluteFill} /> : null}
            {slot.overlay > 0 ? (
              <View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(0,0,0,${slot.overlay})` }]}
              />
            ) : null}
            {canSwap && slot.idx === 0 ? (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  right: 4,
                  bottom: 4,
                  borderRadius: 6,
                  paddingHorizontal: 5,
                  paddingVertical: 1.5,
                  backgroundColor: 'rgba(0,0,0,0.68)',
                }}
              >
                <Text className="font-t3-bold text-[9px] text-white">{`${activeIndex + 1}/${valid.length}`}</Text>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );

  if (!canSwap) return deck;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Swap poster, showing ${activeIndex + 1} of ${valid.length}`}
      hitSlop={4}
      onTouchStart={(event) => {
        swiped.current = false;
        touchStart.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
      }}
      onTouchEnd={(event) => {
        const start = touchStart.current;
        touchStart.current = null;
        if (!start) return;
        const dx = event.nativeEvent.pageX - start.x;
        const dy = event.nativeEvent.pageY - start.y;
        if (Math.abs(dx) >= SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy)) {
          swiped.current = true;
          cycle(dx < 0 ? 1 : -1);
        }
      }}
      onPress={(event) => {
        event.stopPropagation();
        if (swiped.current) {
          swiped.current = false;
          return;
        }
        cycle(1);
      }}
      className="active:opacity-90"
    >
      {deck}
    </Pressable>
  );
}
