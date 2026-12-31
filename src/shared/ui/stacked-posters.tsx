import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';

const FALLBACK_COLORS = ['#4f2d4b', '#1f4e56', '#6b3e26', '#2b3a67', '#3f4b18'];

/** A deck of up to three overlapping vertical poster thumbnails for a list card. */
export function StackedPosters({
  posters,
  seed = 0,
  scale = 1,
}: {
  posters: (string | null | undefined)[];
  seed?: number;
  /** Multiplies every size, for a bigger deck. */
  scale?: number;
}) {
  // Draw back-to-front so the first item in the list sits on top.
  const slots = [
    { idx: 2, left: 0, width: 50, height: 74, top: 7, overlay: 0.42 },
    { idx: 1, left: 11, width: 54, height: 81, top: 3.5, overlay: 0.22 },
    { idx: 0, left: 22, width: 58, height: 88, top: 0, overlay: 0 },
  ];

  return (
    <View style={{ width: 80 * scale, height: 88 * scale }}>
      {slots.map((slot) => {
        const uri = tmdbImageUrl(posters[slot.idx], 'w185');
        const bg = FALLBACK_COLORS[Math.abs(seed + slot.idx) % FALLBACK_COLORS.length]!;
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
            {uri ? <Image source={uri} contentFit="cover" transition={200} style={StyleSheet.absoluteFill} /> : null}
            {slot.overlay > 0 ? (
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(0,0,0,${slot.overlay})` }]} />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
