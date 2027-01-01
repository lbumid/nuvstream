import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import type { ListItem } from '@/shared/services/library/lists.repository';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { Trash2Icon } from '@/shared/ui/icons';
import { Pressable } from '@/shared/ui/pressable';

const ACTION_WIDTH = 96;
const OPEN_THRESHOLD = 44;
const FALLBACK_COLORS = ['#3b243f', '#1c3a57', '#35224c', '#1e4231', '#4c2c1f'];

/** Numbered list item card that supports swiping left to reveal a Remove action. */
export function SwipeableListItem({
  item,
  rank,
  onPress,
  onRemove,
}: {
  item: ListItem;
  rank: number;
  onPress: () => void;
  onRemove: () => void;
}) {
  const translateX = useSharedValue(0);
  const startX = useSharedValue(0);
  const posterUri = tmdbImageUrl(item.posterPath, 'w185');
  const fallbackBg = FALLBACK_COLORS[Math.abs(item.titleId) % FALLBACK_COLORS.length]!;
  const typeLabel = item.mediaType === 'tv' ? 'Series' : 'Movie';

  const pan = usePanGesture({
    activeOffsetX: [-12, 12],
    failOffsetY: [-10, 10],
    onBegin: () => {
      'worklet';
      startX.value = translateX.value;
    },
    onUpdate: (event) => {
      'worklet';
      const next = startX.value + event.translationX;
      translateX.value = Math.min(0, Math.max(-ACTION_WIDTH - 12, next));
    },
    onDeactivate: () => {
      'worklet';
      const shouldOpen = translateX.value <= -OPEN_THRESHOLD;
      translateX.value = withTiming(shouldOpen ? -ACTION_WIDTH : 0, { duration: 180 });
    },
  });

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const handlePress = () => {
    if (translateX.value < -8) {
      translateX.value = withTiming(0, { duration: 180 });
      return;
    }
    onPress();
  };

  return (
    <View className="relative overflow-hidden rounded-[18px] bg-[#e05246]">
      <View
        collapsable={false}
        style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: ACTION_WIDTH, zIndex: 0 }}
      >
        <Pressable
          onPress={onRemove}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${item.title}`}
          className="flex-1 items-center justify-center gap-1 active:opacity-80"
        >
          <Trash2Icon size={18} color="#ffffff" />
          <Text className="font-t3-bold text-xs text-white">Remove</Text>
        </Pressable>
      </View>

      <GestureDetector gesture={pan}>
        <Animated.View collapsable={false} style={[{ zIndex: 1 }, rowStyle]}>
          <Pressable
            onPress={handlePress}
            accessibilityRole="button"
            accessibilityLabel={`${rank}. ${item.title}, ${typeLabel}`}
            className="flex-row items-center gap-3 rounded-[18px] border border-border bg-card px-3.5 py-2.5 active:opacity-90"
          >
            <Text className="w-6 text-center font-t3-bold text-sm text-primary-text">{rank}</Text>
            <View
              style={{ width: 44, height: 64, backgroundColor: fallbackBg }}
              className="overflow-hidden rounded-[10px] border border-border"
            >
              {posterUri ? <Image source={posterUri} contentFit="cover" transition={200} style={StyleSheet.absoluteFill} /> : null}
            </View>
            <View className="flex-1 gap-0.5">
              <Text numberOfLines={1} className="font-t3-bold text-[15px] text-foreground">
                {item.title}
              </Text>
              <Text numberOfLines={1} className="font-t3-regular text-xs text-foreground-muted">
                {typeLabel}
              </Text>
            </View>
          </Pressable>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
