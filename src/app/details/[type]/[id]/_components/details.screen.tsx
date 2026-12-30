import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Share, Text, View } from 'react-native';


import { BookmarkIcon, FilmIcon, ImagesIcon, ListPlusIcon } from '@/shared/ui/icons';
import { findDownload } from '@/shared/services/downloads/library';
import { playDownload } from '@/shared/services/downloads/play-download';
import { useDownloads } from '@/shared/services/downloads/use-downloads';
import { FAVORITES_ID } from '@/shared/services/library/lists.repository';
import { isCompleted } from '@/shared/services/library/watch-progress.repository';
import type { CatalogDetails, CatalogEpisode, MediaType } from '@/shared/services/metadata/catalog.types';
import { useCertification, useCollection, useOmdbRatings, useSeason, useTitleDetails } from '@/shared/services/metadata/hooks';
import { titleOf, yearOf } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { resolvePlayLabel } from '@/shared/services/player/play-label';
import type { SeriesContext } from '@/shared/services/player/series';
import { useTrailerPlayback } from '@/shared/services/youtube/use-trailer-playback';
import { hasTitle, useListsStore } from '@/shared/state/use-lists-store';
import { Button, Notice } from '@/shared/ui/controls';
import { DetailsSkeleton } from '@/shared/ui/skeleton/page-skeletons';

import { AddToListSheet } from './add-to-list.sheet';
import { DetailsActionsSection } from './details-actions-section';
import { DetailsArtworksModal, type ArtworkTab } from './details-artworks-modal';
import { DetailsCastSection } from './details-cast-section';
import { DetailsCollectionSection } from './details-collection-section';
import { DetailsEpisodesSection, type EpisodeRow } from './details-episodes-section';
import { DetailsHeroSection, type Rating, useBackdropHeight } from './details-hero-section';
import { DetailsRecommendationsSection } from './details-recommendations-section';
import { DetailsSynopsisSection } from './details-synopsis-section';
import { DetailsTrailerSection, type TrailerItem, TrailerPopupSheet } from './details-trailer-section';
import { DownloadButton } from './download-button';
import { SourceSheet } from './source-sheet';
import { useSeasonDownload } from './use-season-download';
import { type PlayTarget, useSourcePicker } from './use-source-picker';
import { useTitleProgress } from './use-title-progress';

/** How long the backdrop stays before the trailer starts over it. */
const TRAILER_DELAY_MS = 2500;

export function DetailsScreen({ type, titleId }: { type: MediaType; titleId: number }) {
  const { data: details, isError, error, refetch } = useTitleDetails(titleId, type);
  const backdropHeight = useBackdropHeight();

  if (isError) {
    return (
      <View className="flex-1 justify-center gap-3 bg-screen p-6">
        <Notice text={error.message} />
        <Button label="Try again" variant="secondary" onPress={() => void refetch()} />
      </View>
    );
  }
  if (!details) return <DetailsSkeleton backdropHeight={backdropHeight} />;
  return <DetailsContent type={type} details={details} />;
}

function DetailsContent({ type, details }: { type: MediaType; details: CatalogDetails }) {
  const titleId = details.id;
  const title = titleOf(details);
  const year = yearOf(details);
  const posterUrl = tmdbImageUrl(details.poster_path);
  const imdbId = details.imdb_id || details.external_ids?.imdb_id;

  const { data: collection } = useCollection(details.belongs_to_collection?.id);
  const { data: certification } = useCertification(titleId, type);
  const { data: omdb } = useOmdbRatings(imdbId);
  const progress = useTitleProgress(`tmdb:${type}:${titleId}`);
  const downloads = useDownloads();
  const picker = useSourcePicker();
  const seasonDownload = useSeasonDownload();

  // Season: the one picked, else the one watched last, else the first.
  const seasons = (details.seasons ?? []).filter((s) => s.season_number > 0);
  const watchedSeason = Number(/:s(\d+)e/.exec(progress[0]?.resumeKey ?? '')?.[1]) || undefined;
  const [pickedSeason, setPickedSeason] = useState<number | null>(null);
  const season = type === 'tv' ? (pickedSeason ?? watchedSeason ?? seasons[0]?.season_number ?? 1) : -1;
  const seasonQuery = useSeason(titleId, season);

  const [artworks, setArtworks] = useState<ArtworkTab | null>(null);
  const [addingToList, setAddingToList] = useState(false);

  const trailers: TrailerItem[] = (details.videos?.results ?? []).filter(
    (v) => (v.type === 'Trailer' || v.type === 'Teaser') && v.site === 'YouTube',
  );
  const mainTrailer = trailers[0] ?? null;
  const [activeTrailer, setActiveTrailer] = useState<TrailerItem | null>(null);
  const [autoPlayTrailer, setAutoPlayTrailer] = useState(false);
  const [muted, setMuted] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setAutoPlayTrailer(true), TRAILER_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  // Only one trailer plays at a time, and none while sources are being picked, a popup is open, or another page is on top.
  const focused = useIsFocused();
  const background = useTrailerPlayback(
    focused && autoPlayTrailer && !activeTrailer && !picker.target ? (mainTrailer?.key ?? null) : null,
  );
  const popupPlayback = useTrailerPlayback(focused && activeTrailer ? activeTrailer.key : null);

  const { lists, load, setMember } = useListsStore();
  useEffect(() => void load(), [load]);
  const listItem = { titleId, mediaType: type, title, posterPath: details.poster_path };
  const favorite = hasTitle(lists.find((l) => l.id === FAVORITES_ID), listItem);

  const tmdbRef = {
    kind: 'tmdb' as const,
    id: titleId,
    title,
    year: year ? Number(year) : null,
    alternativeTitles: (details.alternative_titles?.titles ?? details.alternative_titles?.results ?? []).map((t) => t.title),
  };
  const logo = details.images?.logos?.[0];
  const logoUri = tmdbImageUrl(logo?.file_path, 'w500');
  const art = { posterUrl, backdropUrl: tmdbImageUrl(details.backdrop_path, 'w780'), logoUrl: logoUri };
  const library = { mediaKey: `tmdb:${type}:${titleId}` };
  const info = {
    title,
    ...art,
    year: tmdbRef.year,
    imdbId,
    library,
    // Animation from Japan. TMDB has no other mark for anime.
    ...(details.original_language === 'ja' && details.genres.some((genre) => genre.id === 16)
      ? { animeTitles: [title, ...tmdbRef.alternativeTitles] }
      : {}),
  };

  const movieTarget: PlayTarget = {
    heading: title,
    ref: { ...tmdbRef, type: 'movie' },
    meta: { key: library.mediaKey, kind: 'movie', showTitle: title, ...art, resumeKey: library.mediaKey },
    info: { ...info, description: details.overview },
  };

  const episodeTarget = (episode: CatalogEpisode): PlayTarget => {
    const { season_number: s, episode_number: e } = episode;
    const series: SeriesContext = {
      kind: 'tmdb',
      show: { id: titleId, title, year: tmdbRef.year, alternativeTitles: tmdbRef.alternativeTitles },
      seasons: (details.seasons ?? []).map((x) => ({ number: x.season_number, name: x.name })),
      season: s,
      episode: e,
    };
    return {
      heading: `${title} S${s}E${e}`,
      ref: { ...tmdbRef, type: 'tv', season: s, episode: e },
      meta: {
        key: library.mediaKey,
        kind: 'series',
        showTitle: title,
        ...art,
        resumeKey: `${library.mediaKey}:s${s}e${e}`,
        season: s,
        episode: e,
        episodeName: episode.name,
      },
      info: {
        ...info,
        series,
        episodeLine: [`S${s} E${e}`, episode.name].filter(Boolean).join(' • '),
        description: episode.overview || details.overview,
      },
    };
  };

  const today = new Date().toISOString().slice(0, 10);
  const listed = type === 'tv' ? (seasonQuery.data?.episodes ?? []) : [];
  const episodes: EpisodeRow[] = listed.map((episode) => ({
    target: episodeTarget(episode),
    title: `${episode.episode_number}. ${episode.name}`,
    badge: `S${episode.season_number} E${episode.episode_number}`,
    imageUrl: tmdbImageUrl(episode.still_path, 'w300'),
    date: episode.air_date
      ? new Date(episode.air_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : null,
    overview: episode.overview,
  }));
  const aired = episodes.filter((_, i) => !listed[i]!.air_date || listed[i]!.air_date <= today).map((e) => e.target);

  // Play continues the unfinished episode, else starts the first one not yet watched.
  const stateOf = (target: PlayTarget) => progress.find((p) => p.resumeKey === target.meta.resumeKey);
  const nextEpisode =
    aired.find((t) => stateOf(t) && !isCompleted(stateOf(t)!)) ?? aired.find((t) => !stateOf(t)) ?? aired[0] ?? null;
  const playTarget = type === 'movie' ? movieTarget : nextEpisode;
  const playProgress = playTarget ? stateOf(playTarget) ?? null : null;
  const playLabel = resolvePlayLabel({
    kind: type === 'movie' ? 'movie' : 'series',
    season: playTarget?.meta.season,
    episode: playTarget?.meta.episode,
    progress: playProgress,
    available: playTarget !== null || (type === 'tv' && seasonQuery.isLoading),
  });
  const play = () => {
    if (playTarget) void picker.open(playTarget);
  };

  const backdrops = details.images?.backdrops ?? [];
  const posters = details.images?.posters ?? [];
  const cast = details.credits?.cast ?? [];
  const crew = (...jobs: string[]) => details.credits?.crew?.find((c) => jobs.includes(c.job))?.name;

  const tmdbScore = details.vote_average ? details.vote_average.toFixed(1) : null;
  const ratings: Rating[] = (
    [
      ['IMDb', omdb?.imdbRating],
      ['TMDB', tmdbScore],
      ['Rotten Tomatoes', omdb?.rottenTomatoes],
      ['Metacritic', omdb?.metascore],
    ] as const
  ).flatMap(([source, value]) => (value ? [{ source, value }] : []));

  const minutes = details.runtime || details.episode_run_time?.[0];
  const duration = minutes
    ? `${minutes}m`
    : details.number_of_seasons
      ? `${details.number_of_seasons} ${details.number_of_seasons === 1 ? 'Season' : 'Seasons'}`
      : null;

  const recommendations = details.recommendations?.results ?? [];

  return (
    <View className="flex-1 bg-screen">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 60 }}>
        <DetailsHeroSection
          title={title}
          backdropUri={tmdbImageUrl(details.backdrop_path ?? details.poster_path, 'w1280')}
          logo={logoUri ? { uri: logoUri, aspect: logo?.aspect_ratio || 2.5 } : null}
          meta={[year, duration]}
          ageRating={certification?.certification ?? omdb?.rated}
          ratings={ratings}
          trailer={mainTrailer ? { playback: background, muted, toggleMute: () => setMuted((v) => !v) } : undefined}
          onShare={() => void Share.share({ title, message: `Watch "${title}" on Nuvstream!` })}
        />
        <DetailsActionsSection
          onPlay={play}
          playLabel={playLabel}
          playDisabled={playTarget === null}
          pinned={
            type === 'movie' && findDownload(downloads, movieTarget.ref) ? (
              <DownloadButton record={findDownload(downloads, movieTarget.ref)} onPlay={playDownload} />
            ) : null
          }
          secondaryActions={[
            ...(mainTrailer
              ? [{ key: 'trailer', label: 'Watch trailer', icon: FilmIcon, onPress: () => setActiveTrailer(mainTrailer) }]
              : []),
            ...(backdrops.length + posters.length > 0
              ? [{ key: 'artworks', label: 'Artworks', icon: ImagesIcon, onPress: () => setArtworks('backdrops') }]
              : []),
            { key: 'list', label: 'Add to list', icon: ListPlusIcon, onPress: () => setAddingToList(true) },
            {
              key: 'favorite',
              label: favorite ? 'Remove from favorites' : 'Add to favorites',
              icon: BookmarkIcon,
              active: favorite,
              onPress: () => void setMember(FAVORITES_ID, listItem, !favorite),
              onLongPress: () => setAddingToList(true),
            },
          ]}
        />
        <DetailsSynopsisSection
          overview={details.overview}
          director={crew('Director') ?? omdb?.director}
          writer={crew('Screenplay', 'Writer') ?? omdb?.writer}
        />
        {type === 'tv' ? (
          <DetailsEpisodesSection
            seasons={seasons.map((s) => ({ number: s.season_number, name: `Season ${s.season_number}` }))}
            selectedSeason={season}
            onSelectSeason={setPickedSeason}
            episodes={episodes}
            loading={seasonQuery.isLoading}
            progress={progress}
            onOpen={(target) => void picker.open(target)}
            download={{
              progress: seasonDownload.progress,
              label: 'Download season',
              onPress: () => seasonDownload.confirm(aired),
              onStop: seasonDownload.stop,
            }}
          />
        ) : null}
        {collection ? <DetailsCollectionSection collection={collection} currentTitleId={titleId} /> : null}
        {cast.length > 0 ? (
          <View className="mt-7">
            <Text className="mb-3 px-4 font-t3-bold text-lg text-foreground">Cast</Text>
            <DetailsCastSection cast={cast} />
          </View>
        ) : null}
        {trailers.length > 0 ? (
          <View className="mt-7">
            <Text className="mb-3 px-4 font-t3-bold text-lg text-foreground">Trailers</Text>
            <DetailsTrailerSection trailers={trailers} onSelect={setActiveTrailer} />
          </View>
        ) : null}
        {recommendations.length > 0 ? (
          <View className="mt-7">
            <Text className="mb-3 px-4 font-t3-bold text-lg text-foreground">More Like This</Text>
            <DetailsRecommendationsSection items={recommendations} type={type} />
          </View>
        ) : null}
      </ScrollView>

      <DetailsArtworksModal
        visible={artworks !== null}
        tab={artworks ?? 'backdrops'}
        onTabChange={setArtworks}
        onClose={() => setArtworks(null)}
        backdrops={backdrops}
        posters={posters}
      />
      {addingToList ? <AddToListSheet item={listItem} onClose={() => setAddingToList(false)} /> : null}
      {activeTrailer ? (
        <TrailerPopupSheet
          trailer={activeTrailer}
          contentTitle={title}
          playback={popupPlayback}
          onClose={() => setActiveTrailer(null)}
        />
      ) : null}
      {picker.target ? <SourceSheet picker={picker} /> : null}
    </View>
  );
}
