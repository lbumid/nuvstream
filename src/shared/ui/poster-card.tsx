import { Image } from 'expo-image';
import { useRef } from 'react';
import { Text, View } from 'react-native';

import { useLayoutStore } from '@/shared/state/use-layout-store';
import { StarIcon } from '@/shared/ui/icons';
import { STAR } from '@/shared/theme/index';
import { openTitleMenu, type MenuTitle, type ViewRef } from '@/shared/ui/title-menu';
import { Pressable } from '@/shared/ui/pressable';

type Props = {
  title: string;
  posterUrl: string | null;
  subtitle?: string | null;
  /** Shown in the primary color above the subtitle, such as the role someone played. */
  detail?: string | null;
  rating?: number | null;
  badge?: string;
  selected?: boolean;
  onPress: () => void;
  /** The TMDB title behind the poster. With it, a long press opens the title menu. */
  menu?: MenuTitle;
  width?: number;
  /** How far the title has been watched, as a percentage. Draws a bar along the bottom. */
  progress?: number;
};

export function PosterCard({ title, posterUrl, subtitle, detail, rating, badge, selected, onPress, menu, width: fixedWidth, progress }: Props) {
  const { posterWidth, posterRadius, hideLabels } = useLayoutStore();
  const width = fixedWidth ?? posterWidth;
  const poster = useRef<ViewRef>(null);
  return (
    <Pressable
      onPress={onPress}
      onLongPress={menu ? () => openTitleMenu(menu, poster.current) : undefined}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      style={{ width }}
      className="active:opacity-80"
    >
      <View
        ref={poster}
        collapsable={false}
        style={{ width, height: Math.round(width * 1.5), borderRadius: posterRadius }}
        className={`overflow-hidden bg-grouped-card ${selected ? 'border-2 border-primary' : 'border border-border'}`}
      >
        {posterUrl ? (
          <Image source={posterUrl} transition={200} style={{ width: '100%', height: '100%' }} contentFit="cover" />
        ) : (
          <View className="flex-1 items-center justify-center p-2">
            <Text className="text-center font-t3-medium text-xs text-foreground-muted" numberOfLines={3}>
              {title}
            </Text>
          </View>
        )}
        {badge ? (
          <View className="absolute left-1.5 top-1.5 rounded bg-black/80 px-1.5 py-0.5">
            <Text className="font-t3-bold text-[10px] text-white">{badge}</Text>
          </View>
        ) : null}
        {rating ? (
          <View className="absolute right-1.5 top-1.5 flex-row items-center gap-0.5 rounded bg-black/80 px-1.5 py-0.5">
            <StarIcon size={9} color={STAR} fill={STAR} />
            <Text className="font-t3-bold text-[10px] text-white">{rating.toFixed(1)}</Text>
          </View>
        ) : null}
        {progress !== undefined ? (
          <View className="absolute bottom-0 left-0 right-0 h-1 bg-black/60">
            <View className="h-full bg-primary" style={{ width: `${progress}%` }} />
          </View>
        ) : null}
      </View>
      {hideLabels ? null : (
        <>
          <Text numberOfLines={1} className={`mt-1.5 font-t3-medium text-[13px] ${selected ? 'text-primary-text' : 'text-foreground'}`}>
            {title}
          </Text>
          {detail ? (
            <Text numberOfLines={1} className="mt-0.5 font-t3-regular text-[11px] text-primary-text">
              {detail}
            </Text>
          ) : null}
          {subtitle ? (
            <Text numberOfLines={1} className="mt-0.5 font-t3-regular text-xs text-foreground-muted">
              {subtitle}
            </Text>
          ) : null}
        </>
      )}
    </Pressable>
  );
}
