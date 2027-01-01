import { type ReactNode, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { findDownload } from '@/shared/services/downloads/library';
import { playDownload } from '@/shared/services/downloads/play-download';
import { useDownloads } from '@/shared/services/downloads/use-downloads';
import { resolvePlayLabel } from '@/shared/services/player/play-label';

import { DetailsActionsSection } from './details-actions-section';
import { DetailsEpisodesSection, type EpisodeRow } from './details-episodes-section';
import { DetailsHeroSection } from './details-hero-section';
import { DetailsSynopsisSection } from './details-synopsis-section';
import { DownloadButton } from './download-button';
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
  const playProgress = playTarget ? progress.find((p) => p.resumeKey === playTarget.meta.resumeKey) ?? null : null;
  const playLabel = resolvePlayLabel({
    kind: movie ? 'movie' : 'series',
    season: playTarget?.meta.season,
    episode: playTarget?.meta.episode,
    progress: playProgress,
    available: playTarget !== null,
  });
  const play = () => {
    if (playTarget) void picker.open(playTarget);
  };
  const record = movie ? findDownload(downloads, movie.ref) : null;

  return (
    <View className="flex-1 bg-screen">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 60 }}>
        <DetailsHeroSection title={name} backdropUri={backdropUrl} meta={metaLine} />
        <DetailsActionsSection
          onPlay={play}
          playLabel={playLabel}
          playDisabled={playTarget === null}
          pinned={record ? <DownloadButton record={record} onPlay={playDownload} /> : null}
        />
        <DetailsSynopsisSection overview={plot} />
        {controls}
        {episodes.length > 0 ? (
          <DetailsEpisodesSection
            seasons={seasons.map((n) => ({ number: n, name: n === 0 ? 'Specials' : `Season ${n}` }))}
            selectedSeason={season}
            onSelectSeason={setPickedSeason}
            episodes={rows}
            progress={progress}
            onOpen={(target) => void picker.open(target)}
            download={{
              progress: seasonDownload.progress,
              label: seasons.length > 1 ? 'Download season' : 'Download all episodes',
              onPress: () => seasonDownload.confirm(rows.map((r) => r.target)),
              onStop: seasonDownload.stop,
            }}
          />
        ) : null}
      </ScrollView>
      {picker.target ? <SourceSheet picker={picker} /> : null}
    </View>
  );
}
