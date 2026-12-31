import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { findDownload } from '@/shared/services/downloads/library';
import { playDownload } from '@/shared/services/downloads/play-download';
import { useDownloads } from '@/shared/services/downloads/use-downloads';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { resolvePlayLabel } from '@/shared/services/player/play-label';
import { cloudstreamLoad } from '@/shared/services/sources/platform';
import type { CloudstreamEpisode } from '@/shared/services/sources/types';
import { Button, Notice } from '@/shared/ui/controls';
import { DetailsSkeleton } from '@/shared/ui/skeleton/page-skeletons';

import { DetailsActionsSection } from './details-actions-section';
import { DetailsEpisodesSection, type EpisodeRow } from './details-episodes-section';
import { DetailsHeroSection, useBackdropHeight } from './details-hero-section';
import { DetailsSynopsisSection } from './details-synopsis-section';
import { DownloadButton } from './download-button';
import { SourceSheet } from './source-sheet';
import { useSeasonDownload } from './use-season-download';
import { type PlayTarget, useSourcePicker } from './use-source-picker';
import { useTitleProgress } from './use-title-progress';

/** A title that a CloudStream extension lists, laid out like a TMDB title. */
export function ExtensionDetailsScreen({ pluginId, url, title }: { pluginId: string; url: string; title: string }) {
  const backdropHeight = useBackdropHeight();
  const downloads = useDownloads();
  const picker = useSourcePicker();
  const seasonDownload = useSeasonDownload();
  const mediaKey = `cs:${pluginId}:${url}`;
  const progress = useTitleProgress(mediaKey);
  const [pickedSeason, setPickedSeason] = useState<number | null>(null);

  const page = useQuery({
    queryKey: ['extension-title', pluginId, url],
    queryFn: async () => {
      const manager = await getPluginManager();
      const plugin = manager.listInstalledPlugins().find((p) => p.id === pluginId);
      if (!plugin) throw new Error('CloudStream extension is not installed.');
      return cloudstreamLoad(plugin, url);
    },
  });

  if (page.isError) {
    return (
      <View className="flex-1 justify-center gap-3 bg-screen p-6">
        <Notice text={page.error.message} />
        <Button label="Try again" variant="secondary" onPress={() => void page.refetch()} />
      </View>
    );
  }
  const meta = page.data;
  if (!meta) return <DetailsSkeleton backdropHeight={backdropHeight} />;

  const name = meta.name || title;
  const info = {
    title: name,
    posterUrl: meta.posterUrl,
    library: { mediaKey, pluginId, pageUrl: url },
    description: meta.plot,
    ...(/anime|ova/i.test(meta.type) ? { animeTitles: [name] } : {}),
  };
  const ref = (data: string) => ({ kind: 'cloudstream' as const, pluginId, provider: meta.provider, data });

  const episodeTarget = (episode: CloudstreamEpisode, index: number): PlayTarget => {
    const number = episode.episode ?? index + 1;
    const label = `${episode.season ? `S${episode.season}` : ''}E${number}`;
    return {
      heading: `${name} ${label}`,
      ref: ref(episode.data),
      meta: {
        key: mediaKey,
        kind: 'series',
        showTitle: name,
        posterUrl: meta.posterUrl,
        resumeKey: `cs:${pluginId}:${episode.data}`,
        season: episode.season,
        episode: number,
        episodeName: episode.name,
      },
      info: {
        ...info,
        episodeLine: [label, episode.name].filter(Boolean).join(' • '),
        series: { kind: 'cloudstream', pluginId, provider: meta.provider, episodes: meta.episodes, data: episode.data },
      },
    };
  };

  const movie: PlayTarget | null =
    meta.episodes.length === 0 && meta.dataUrl
      ? {
          heading: name,
          ref: ref(meta.dataUrl),
          meta: { key: mediaKey, kind: 'movie', showTitle: name, posterUrl: meta.posterUrl, resumeKey: `cs:${pluginId}:${meta.dataUrl}` },
          info,
        }
      : null;

  const seasons = [...new Set(meta.episodes.flatMap((e) => (e.season ? [e.season] : [])))].sort((a, b) => a - b);
  const season = pickedSeason ?? seasons[0];
  const rows: EpisodeRow[] = meta.episodes
    .map((episode, index) => ({ episode, target: episodeTarget(episode, index) }))
    .filter(({ episode }) => seasons.length === 0 || episode.season === season)
    .map(({ episode, target }) => ({
      target,
      title: episode.name ?? `Episode ${target.meta.episode}`,
      badge: `${episode.season ? `S${episode.season} ` : ''}E${target.meta.episode}`,
      imageUrl: meta.posterUrl,
      date: null,
      overview: null,
    }));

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
        <DetailsHeroSection
          title={name}
          backdropUri={meta.posterUrl}
          meta={[meta.year, meta.provider]}
        />
        <DetailsActionsSection
          onPlay={play}
          playLabel={playLabel}
          playDisabled={playTarget === null}
          pinned={record ? <DownloadButton record={record} onPlay={playDownload} /> : null}
        />
        <DetailsSynopsisSection overview={meta.plot} />
        {meta.episodes.length > 0 ? (
          <DetailsEpisodesSection
            seasons={seasons.map((n) => ({ number: n, name: `Season ${n}` }))}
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
