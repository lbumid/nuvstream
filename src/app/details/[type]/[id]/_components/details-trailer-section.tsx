import * as WebBrowser from 'expo-web-browser';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { youtubeWatchUrl } from '@/shared/services/youtube/resolver.service';
import { TrailerPlayer } from '@/shared/services/youtube/trailer-player';
import type { TrailerPlayback } from '@/shared/services/youtube/use-trailer-playback';
import { Skeleton } from '@/shared/ui/skeleton/skeleton';

type Props = {
  activeKey: string;
  playback: TrailerPlayback;
  trailers: { id: string; key: string; name: string }[];
  onSelect: (key: string) => void;
};

export function DetailsTrailerSection({ activeKey, playback, trailers, onSelect }: Props) {
  return (
    <View className="px-4">
      <View className="aspect-[16/9] w-full overflow-hidden rounded-xl bg-black">
        {playback.status === 'ready' && playback.stream ? (
          <TrailerPlayer
            stream={playback.stream}
            muted={false}
            autoPlay
            controls="compact"
            contentFit="cover"
            onPlayerError={playback.notifyPlayerError}
          />
        ) : playback.status === 'failed' ? (
          <View className="flex-1 items-center justify-center gap-3 px-4">
            <Text className="text-center font-t3-regular text-sm text-white">{"Couldn't load this trailer."}</Text>
            <View className="flex-row gap-2">
              <Pressable
                onPress={() => void WebBrowser.openBrowserAsync(youtubeWatchUrl(activeKey))}
                className="rounded-full bg-primary px-4 py-2 active:opacity-80"
              >
                <Text className="font-t3-bold text-sm text-primary-foreground">Play on YouTube</Text>
              </Pressable>
              <Pressable onPress={playback.retry} className="rounded-full bg-white/15 px-4 py-2 active:opacity-80">
                <Text className="font-t3-bold text-sm text-white">Retry</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Skeleton width="100%" height="100%" className="rounded-none" />
        )}
      </View>
      {trailers.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingTop: 10 }}
        >
          {trailers.map((t) => (
            <Pressable
              key={t.id}
              onPress={() => onSelect(t.key)}
              accessibilityState={{ selected: activeKey === t.key }}
              className={`rounded-lg border px-3 py-1.5 ${activeKey === t.key ? 'border-primary bg-update' : 'border-border bg-grouped-card'}`}
            >
              <Text
                className={`font-t3-medium text-xs ${activeKey === t.key ? 'text-primary-text' : 'text-foreground-muted'}`}
                numberOfLines={1}
              >
                {t.name}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}
