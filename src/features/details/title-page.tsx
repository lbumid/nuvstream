import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { findDownload } from '@/shared/services/downloads/library';
import { playDownload } from '@/shared/services/downloads/play-download';
import { useDownloads } from '@/shared/services/downloads/use-downloads';
import { openDirectPlayer } from '@/shared/services/player/direct-play';
import { resolvePlayLabel } from '@/shared/services/player/play-label';
import { getPreferences } from '@/shared/services/player/preferences';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { prefetchSources, usePrefetchSources } from '@/shared/services/sources/use-source-cache';
import { CollapsibleHeader, HEADER_CONTENT_HEIGHT } from '@/shared/ui/collapsible-header';

import { DetailsActionsSection } from './details-actions-section';
import { DetailsEpisodesSection, type EpisodeRow } from './details-episodes-section';
import { DetailsHeroSection, useBackdropHeight } from './details-hero-section';
import { DetailsSynopsisSection } from './details-synopsis-section';
import { DownloadQualityRow } from './download-quality-row';
import { SourceSheet } from './source-sheet';
import { useSeasonDownload } from './use-season-download';
import { type PlayTarget, useSourcePicker } from './use-source-picker';
import { useTitleProgress } from './use-title-progress';

export type PageEpisode = Omit<EpisodeRow, 'badge'> & { season: number | null };

type Props = {
  name: string;
  backdropUrl: string | null;
  metaLine: (string | number | null)[];
  plot: string | null;
  mediaKey: string;
  /** Set for a title that is one video. */
  movie: PlayTarget | null;
  episodes: PageEpisode[];
  /** Above the episodes. */
  controls?: ReactNode;
};

/** The page of a title that an extension or add-on describes, laid out like a TMDB title. */
export function TitlePage({ name, backdropUrl, metaLine, plot, mediaKey, movie, episodes, controls }: Props) {
  const insets = useSafeAreaInsets();
  const backdropHeight = useBackdropHeight();
  const headerHeight = insets.top + HEADER_CONTENT_HEIGHT;
  const collapseStart = Math.max(0, backdropHeight - headerHeight - 80);
  const collapseEnd = Math.max(collapseStart + 1, backdropHeight - headerHeight + 24);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });

  const downloads = useDownloads();
  const picker = useSourcePicker();
  const seasonDownload = useSeasonDownload();
  const progress = useTitleProgress(mediaKey);
  const [pickedSeason, setPickedSeason] = useState<number | null>(null);

  // Specials, season 0, go last.
  const seasons = [...new Set(episodes.flatMap((e) => (e.season === null ? [] : [e.season])))].sort(
    (a, b) => (a || Infinity) - (b || Infinity),
  );
  // Season: the one picked, else the one watched last, else the first.
  const watched = episodes.find((e) => e.target.meta.resumeKey === progress[0]?.resumeKey)?.season;
  const season = [pickedSeason, watched].find((n) => n != null && seasons.includes(n)) ?? seasons[0];
  const rows: EpisodeRow[] = episodes
    .filter((e) => seasons.length === 0 || e.season === season)
    .map((e) => ({ ...e, badge: `${e.season === null ? '' : `S${e.season} `}E${e.target.meta.episode}` }));

  const nextEpisode =
    rows.find((r) => r.target.meta.resumeKey === progress[0]?.resumeKey)?.target ?? rows[0]?.target ?? null;
  const playTarget = movie ?? nextEpisode;
  const cachedSources = usePrefetchSources(playTarget?.ref ?? null);
  const playProgress = playTarget ? progress.find((p) => p.resumeKey === playTarget.meta.resumeKey) ?? null : null;
  const playLabel = resolvePlayLabel({
    kind: movie ? 'movie' : 'series',
    season: playTarget?.meta.season,
    episode: playTarget?.meta.episode,
    progress: playProgress,
    available: playTarget !== null,
  });
  const openToPlay = async (target: PlayTarget) => {
    const { store } = await getPluginManager();
    if (getPreferences(store).showProviderPicker) return picker.open(target);
    return openDirectPlayer(target);
  };
  const play = () => {
    if (playTarget) void openToPlay(playTarget);
  };
  const record = playTarget ? findDownload(downloads, playTarget.ref) : null;
  const downloadLabel =
    !movie && playTarget?.meta.episode
      ? `Download ${playTarget.meta.season ? `S${playTarget.meta.season} ` : ''}E${playTarget.meta.episode}`
      : 'Download';

  return (
    <View className="flex-1 bg-screen">
      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 60 }}
        scrollEventThrottle={16}
        onScroll={onScroll}
      >
        <DetailsHeroSection title={name} backdropUri={backdropUrl} meta={metaLine} showHeaderButtons={false} />
        <DetailsActionsSection
          onPlay={play}
          playLabel={playLabel}
          playDisabled={playTarget === null}
        />
        {playTarget ? (
          <DownloadQualityRow
            target={playTarget}
            label={downloadLabel}
            record={record}
            onPlayDownload={playDownload}
            sourcesState={cachedSources}
            onRetry={() => void prefetchSources(playTarget.ref, { force: true })}
          />
        ) : null}
        <DetailsSynopsisSection overview={plot} />
        {controls}
        {episodes.length > 0 ? (
          <DetailsEpisodesSection
            seasons={seasons.map((n) => ({ number: n, name: n === 0 ? 'Specials' : `Season ${n}` }))}
            selectedSeason={season}
            onSelectSeason={setPickedSeason}
            episodes={rows}
            progress={progress}
            onOpen={(target) => void openToPlay(target)}
            download={{
              progress: seasonDownload.progress,
              label: seasons.length > 1 ? 'Download season' : 'Download all episodes',
              onPress: () => seasonDownload.confirm(rows.map((r) => r.target)),
              onStop: seasonDownload.stop,
              qualityPicker: seasonDownload.qualityPicker,
            }}
          />
        ) : null}
      </Animated.ScrollView>
      <CollapsibleHeader title={name} scrollY={scrollY} collapseStart={collapseStart} collapseEnd={collapseEnd} />
      {picker.target ? <SourceSheet picker={picker} /> : null}
    </View>
  );
}
