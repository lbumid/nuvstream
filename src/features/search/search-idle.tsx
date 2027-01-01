import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ScrollView, type ScrollViewProps, StyleSheet, Text, View } from 'react-native';

import { routes } from '@/shared/navigation/routes';
import { BROWSE_GENRES } from '@/shared/services/metadata/genres';
import { useGenreBackdrops } from '@/shared/services/metadata/hooks';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { removeRecentSearch, useRecentSearches } from '@/shared/state/use-recent-searches';
import { useColors } from '@/shared/theme/index';
import { XIcon } from '@/shared/ui/icons';

import { HomeRowSection } from '@/features/home/home-row-section';
import { Pressable } from '@/shared/ui/pressable';

const COLUMNS = 4;

function Heading({ children }: { children: string }) {
  return <Text className="font-t3-bold text-xs uppercase tracking-widest text-foreground-muted">{children}</Text>;
}

/** Genres to browse, shown above the search field while nothing is typed. */
export function BrowseGenres() {
  const backdrops = useGenreBackdrops();
  const rows = Array.from({ length: Math.ceil(BROWSE_GENRES.length / COLUMNS) }, (_, i) =>
    BROWSE_GENRES.slice(i * COLUMNS, (i + 1) * COLUMNS),
  );

  return (
    <View className="gap-3 px-4 pb-4 pt-3">
      <Heading>Browse genres</Heading>
      {rows.map((row, rowIndex) => (
        <View key={row[0]!.id} className="flex-row gap-3">
          {row.map((genre, column) => {
            const art = tmdbImageUrl(backdrops[rowIndex * COLUMNS + column], 'w300');
            return (
              <Pressable
                key={genre.id}
                onPress={() => router.push(routes.genre(genre.id, genre.label))}
                accessibilityRole="button"
                style={{ backgroundColor: genre.color }}
                className="h-14 flex-1 justify-end overflow-hidden rounded-xl p-2 active:opacity-80"
              >
                {art ? <Image source={art} contentFit="cover" transition={200} style={StyleSheet.absoluteFill} /> : null}
                {/* The genre's colour fading in from the top, so the tiles stay apart and the name reads at the bottom. */}
                <LinearGradient
                  pointerEvents="none"
                  colors={[`${genre.color}59`, `${genre.color}E6`]}
                  locations={[0, 1]}
                  style={StyleSheet.absoluteFill}
                />
                <Text numberOfLines={1} className="font-t3-bold text-sm text-white">{genre.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** Below the search field before anything is typed: earlier searches. */
export function SearchIdle({
  onPick,
  bottomInset,
  onScroll,
}: {
  onPick: (query: string) => void;
  bottomInset: number;
  onScroll: ScrollViewProps['onScroll'];
}) {
  const colors = useColors();
  const recent = useRecentSearches((s) => s.queries);

  return (
    <ScrollView
      onScroll={onScroll}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop: 8, paddingBottom: 16 + bottomInset, gap: 16 }}
    >
      {recent.length > 0 ? (
        <View className="gap-3 px-4">
          <Heading>Recent</Heading>
          <View className="flex-row flex-wrap gap-2">
            {recent.map((query) => (
              <View key={query} className="flex-row items-center rounded-full bg-grouped-card">
                <Pressable
                  onPress={() => onPick(query)}
                  accessibilityRole="button"
                  accessibilityLabel={`Search ${query}`}
                  className="py-2.5 pl-4 pr-2 active:opacity-75"
                >
                  <Text className="font-t3-medium text-sm text-foreground">{query}</Text>
                </Pressable>
                <Pressable
                  onPress={() => removeRecentSearch(query)}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${query} from recent searches`}
                  className="py-2.5 pl-1 pr-3 active:opacity-75"
                >
                  <XIcon size={15} color={colors.muted} />
                </Pressable>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {/* Nothing typed yet: a few things to pick from, straight from TMDB's trending lists. */}
      <HomeRowSection title="Trending movies" section="trending" mediaType="movie" />
      <HomeRowSection title="Trending shows" section="trending" mediaType="tv" />
    </ScrollView>
  );
}
