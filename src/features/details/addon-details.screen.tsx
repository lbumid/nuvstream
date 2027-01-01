import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';

import { addonMediaKey, titleTarget } from '@/shared/services/addons/catalog';
import { fetchAddonJson } from '@/shared/services/addons/load';
import { type AddonVideo, loadMeta, singleVideoId } from '@/shared/services/addons/meta';
import { listAddons } from '@/shared/services/addons/store';
import { TmdbClient } from '@/shared/services/metadata/tmdb-client';
import { addonEpisodes, addonPlayable, type AddonSeries, episodeLine } from '@/shared/services/player/series';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { getTmdbApiKey } from '@/shared/services/sources/plugin-settings';
import { Button, Notice } from '@/shared/ui/controls';
import { DetailsSkeleton } from '@/shared/ui/skeleton/page-skeletons';
import { holdsHiddenAddress } from '@/shared/utils/redact';

import { useBackdropHeight } from './details-hero-section';
import { DetailsScreen } from './details.screen';
import { type PageEpisode, TitlePage } from './title-page';
import type { PlayTarget } from './use-source-picker';

type Props = { addonId: string; type: string; itemId: string; title: string };

/** An entry of an add-on: TMDB's page when TMDB knows its id, else the add-on's own. */
export function AddonTitleScreen(props: Props) {
  const target = titleTarget(props.itemId);
  if (target.kind === 'tmdb') return <DetailsScreen type={props.type === 'movie' ? 'movie' : 'tv'} titleId={target.tmdbId} />;
  if (target.kind === 'imdb') return <ImdbTitle {...props} imdbId={target.imdbId} />;
  return <AddonDetails {...props} />;
}

function ImdbTitle({ imdbId, ...props }: Props & { imdbId: string }) {
  const backdropHeight = useBackdropHeight();
  const found = useQuery({
    queryKey: ['imdb-title', imdbId],
    queryFn: async () => {
      const key = getTmdbApiKey((await getPluginManager()).store);
      return key ? new TmdbClient({ apiKey: key }).findByImdbId(imdbId) : null;
    },
  });
  if (found.isLoading) return <DetailsSkeleton backdropHeight={backdropHeight} />;
  if (found.data) return <DetailsScreen type={found.data.mediaType} titleId={found.data.id} />;
  return <AddonDetails {...props} />;
}

/** Images the add-on serves itself can carry its address, so those are shown but not saved. */
const saved = (url: string | null) => (url && !holdsHiddenAddress(url) ? url : null);

function AddonDetails({ addonId, type, itemId, title }: Props) {
  const backdropHeight = useBackdropHeight();
  const page = useQuery({
    queryKey: ['addon-title', addonId, type, itemId],
    queryFn: async () => {
      const { store } = await getPluginManager();
      const { addon, meta } = await loadMeta(listAddons(store), addonId, type, itemId, fetchAddonJson);
      return { addonId: addon.id, addonName: addon.name, meta };
    },
    retry: false,
  });

  if (page.isError) {
    return (
      <View className="flex-1 justify-center gap-3 bg-screen p-6">
        <Notice text={page.error.message} />
        <Button label="Try again" variant="secondary" onPress={() => void page.refetch()} />
      </View>
    );
  }
  if (!page.data) return <DetailsSkeleton backdropHeight={backdropHeight} />;

  const { meta, addonName } = page.data;
  const name = meta.name || title;
  const source = { addonId: page.data.addonId, type, metaId: itemId };
  const mediaKey = addonMediaKey(source.addonId, type, itemId);
  const art = { posterUrl: saved(meta.poster), backdropUrl: saved(meta.background) };
  const info = {
    title: name,
    ...art,
    description: meta.description,
    year: meta.year ? Number(meta.year) : null,
    imdbId: titleTarget(itemId).kind === 'imdb' ? itemId : null,
    library: { mediaKey },
    ...(type === 'anime' ? { animeTitles: [name] } : {}),
  };

  const videoId = singleVideoId(meta, type, itemId);
  const movie: PlayTarget | null = videoId
    ? (() => {
        const { ref, resumeKey } = addonPlayable(source, videoId);
        return { heading: name, ref, meta: { key: mediaKey, kind: 'movie', showTitle: name, ...art, resumeKey }, info };
      })()
    : null;

  const series: AddonSeries = { kind: 'addon', ...source, videos: movie ? [] : meta.videos, videoId: '' };
  // The episodes are in the videos' order.
  const episodes: PageEpisode[] = addonEpisodes(series).map((item, index) => {
    const video: AddonVideo = series.videos[index]!;
    const label = `${video.season === null ? '' : `S${video.season}`}E${item.episode}`;
    const released = video.released ? new Date(video.released) : null;
    return {
      target: {
        heading: `${name} ${label}`,
        ref: item.ref,
        meta: {
          key: mediaKey,
          kind: 'series',
          showTitle: name,
          ...art,
          resumeKey: item.resumeKey,
          season: item.season,
          episode: item.episode,
          episodeName: item.name,
        },
        info: { ...info, series: { ...series, videoId: video.id }, episodeLine: episodeLine(item) },
      },
      season: item.season,
      title: item.label,
      imageUrl: item.imageUrl ?? meta.poster,
      date:
        released && !Number.isNaN(released.getTime())
          ? released.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
          : null,
      overview: null,
    };
  });

  return (
    <TitlePage
      name={name}
      backdropUrl={meta.background ?? meta.poster}
      metaLine={[meta.year, addonName]}
      plot={meta.description}
      mediaKey={mediaKey}
      movie={movie}
      episodes={episodes}
    />
  );
}
