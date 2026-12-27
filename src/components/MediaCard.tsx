import { Image, Pressable, Text, View } from 'react-native';

export type MediaCardProps = {
  title: string;
  subtitle?: string | null;
  posterUrl?: string | null;
  onPress: () => void;
  width?: number;
};

export function MediaCard({ title, subtitle, posterUrl, onPress, width = 120 }: MediaCardProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      style={{ width }}
      className="active:opacity-75"
    >
      <View
        style={{ width, height: Math.round(width * 1.5) }}
        className="overflow-hidden rounded-lg bg-grouped-card"
      >
        {posterUrl ? (
          <Image source={{ uri: posterUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
        ) : (
          <View className="flex-1 items-center justify-center p-2">
            <Text className="text-center text-xs font-t3-medium text-foreground-muted" numberOfLines={3}>
              {title}
            </Text>
          </View>
        )}
      </View>
      <Text className="mt-1.5 text-sm font-t3-medium text-foreground" numberOfLines={1}>
        {title}
      </Text>
      {subtitle ? (
        <Text className="font-t3-regular text-xs text-foreground-muted" numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </Pressable>
  );
}
