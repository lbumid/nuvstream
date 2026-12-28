import { LegendList } from '@legendapp/list/react-native';
import { Image } from 'expo-image';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';

import { CheckIcon, FilmIcon, PlayIcon } from '@/shared/ui/icons';
import { findDownload } from '@/shared/services/downloads/library';
import { playDownload } from '@/shared/services/downloads/play-download';
import { useDownloads } from '@/shared/services/downloads/use-downloads';
import { isCompleted, percentWatched, type WatchProgress } from '@/shared/services/library/watch-progress.repository';
import { Button } from '@/shared/ui/controls';
import { SectionHeader } from '@/shared/ui/section-header';
import { EpisodeRowSkeleton } from '@/shared/ui/skeleton/page-skeletons';
import { useColors } from '@/shared/theme/index';

import { DownloadButton } from './download-button';
import type { PlayTarget } from './use-source-picker';

export type EpisodeRow = {
  target: PlayTarget;
  title: string;
  badge: string;
  imageUrl: string | null;
  date: string | null;
  overview: string | null;
};

type Props = {
  seasons?: { number: number; name: string }[];
  selectedSeason?: number;
  onSelectSeason?: (season: number) => void;
  episodes: EpisodeRow[];
  loading?: boolean;
  progress: WatchProgress[];
  onOpen: (target: PlayTarget) => void;
  download: { progress: string | null; label: string; onPress: () => void; onStop: () => void };
};

function ProgressBadge({ progress }: { progress?: WatchProgress }) {
  const colors = useColors();
  if (!progress) return null;
  if (isCompleted(progress)) {
    return (
      <View accessibilityLabel="Watched" className="h-5 w-5 items-center justify-center rounded-full bg-update">
        <CheckIcon size={11} color={colors.primary} strokeWidth={3} />
      </View>
    );
  }
  return (
    <View className="rounded bg-update px-1.5 py-0.5">
      <Text className="font-t3-bold text-[10px] text-update-foreground">{percentWatched(progress)}%</Text>
    </View>
  );
}

export function DetailsEpisodesSection(props: Props) {
  const { seasons = [], selectedSeason, onSelectSeason, episodes, loading, progress, onOpen, download } = props;
  const colors = useColors();
  const downloads = useDownloads();

  return (
    <View className="mt-7">
      <View className="px-4">
        <SectionHeader title="Episodes" className="mb-3" />
        {seasons.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {seasons.map((season) => {
              const selected = season.number === selectedSeason;
              return (
                <Pressable
                  key={season.number}
                  onPress={() => onSelectSeason?.(season.number)}
                  accessibilityState={{ selected }}
                  className={`rounded-xl border px-4 py-2 ${selected ? 'border-primary bg-primary' : 'border-border bg-grouped-card'}`}
                >
                  <Text className={`font-t3-bold text-xs ${selected ? 'text-primary-foreground' : 'text-foreground-muted'}`}>
                    {season.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
        {episodes.length > 0 ? (
          <View className="mt-3">
            {download.progress ? (
              <View className="flex-row items-center gap-2">
                <ActivityIndicator color={colors.primary} />
                <Text className="flex-1 font-t3-regular text-sm text-foreground-muted">{download.progress}</Text>
                <Button label="Stop" variant="plain" onPress={download.onStop} />
              </View>
            ) : (
              <Button label={download.label} variant="secondary" onPress={download.onPress} />
            )}
          </View>
        ) : null}
      </View>

      {/* A fixed-height box, so a long season does not push the rest of the page away. */}
      <View style={{ height: 420 }} className="mt-3 border-y border-border">
        {loading ? (
          <EpisodeRowSkeleton />
        ) : episodes.length === 0 ? (
          <View className="flex-1 items-center justify-center p-6">
            <Text className="text-center font-t3-regular text-sm text-foreground-muted">No episodes available.</Text>
          </View>
        ) : (
          <LegendList
            key={selectedSeason}
            data={episodes}
            extraData={[progress, downloads]}
            recycleItems={false}
            nestedScrollEnabled
            estimatedItemSize={92}
            keyExtractor={(item: EpisodeRow) => item.target.meta.resumeKey}
            renderItem={({ item }: { item: EpisodeRow }) => (
              <View className="flex-row items-center border-b border-border pr-2">
                <Pressable
                  onPress={() => onOpen(item.target)}
                  accessibilityRole="button"
                  accessibilityLabel={`Play ${item.title}`}
                  className="flex-1 flex-row items-start gap-3 py-3 pl-4 active:opacity-80"
                >
                  <View className="h-16 w-28 items-center justify-center overflow-hidden rounded-xl bg-grouped-card">
                    {item.imageUrl ? (
                      <Image source={item.imageUrl} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" />
                    ) : (
                      <FilmIcon size={20} color={colors.muted} />
                    )}
                    <View className="h-6 w-6 items-center justify-center rounded-full bg-white/90">
                      <PlayIcon size={10} color="#000000" fill="#000000" />
                    </View>
                    <View className="absolute left-1 top-1 rounded bg-black/80 px-1.5 py-0.5">
                      <Text className="font-t3-bold text-[9px] text-white">{item.badge}</Text>
                    </View>
                  </View>
                  <View className="flex-1">
                    <View className="flex-row items-center justify-between gap-1">
                      <Text numberOfLines={1} className="flex-1 font-t3-bold text-sm text-foreground">
                        {item.title}
                      </Text>
                      <ProgressBadge progress={progress.find((p) => p.resumeKey === item.target.meta.resumeKey)} />
                    </View>
                    {item.date ? (
                      <Text className="mt-0.5 font-t3-regular text-[10px] text-foreground-muted">{item.date}</Text>
                    ) : null}
                    {item.overview !== null ? (
                      <Text numberOfLines={2} className="mt-1 font-t3-regular text-xs text-foreground-muted">
                        {item.overview || 'No synopsis available for this episode.'}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
                <DownloadButton
                  record={findDownload(downloads, item.target.ref)}
                  onPlay={playDownload}
                  onPick={() => onOpen(item.target)}
                />
              </View>
            )}
          />
        )}
      </View>
    </View>
  );
}
