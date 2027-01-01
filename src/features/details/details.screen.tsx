import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { haptic } from '@/shared/ui/haptics';
import { scheduledReminderIds, scheduleReleaseReminder, cancelReleaseReminder, reminderIdFor } from '@/shared/services/reminders/release-reminder';
import { toast } from '@/shared/ui/toast';
import {
  BellIcon,
  EyeIcon,
  ImagesIcon,
  PlusIcon,
  VolumeIcon,
  VolumeOffIcon,
} from '@/shared/ui/icons';
import { findDownload } from '@/shared/services/downloads/library';
import { playDownload } from '@/shared/services/downloads/play-download';
import { useDownloads } from '@/shared/services/downloads/use-downloads';
import { isCompleted } from '@/shared/services/library/watch-progress.repository';
import type { CatalogCrewMember, CatalogDetails, CatalogEpisode, MediaType } from '@/shared/services/metadata/catalog.types';
import { useCertification, useCollection, useOmdbRatings, useSeason, useTitleDetails } from '@/shared/services/metadata/hooks';
import { titleOf, yearOf } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { resolvePlayLabel } from '@/shared/services/player/play-label';
import { openDirectPlayer } from '@/shared/services/player/direct-play';
import { getPreferences } from '@/shared/services/player/preferences';
import type { SeriesContext } from '@/shared/services/player/series';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { prefetchSources, usePrefetchSources } from '@/shared/services/sources/use-source-cache';
import { useTrailerPlayback } from '@/shared/services/youtube/use-trailer-playback';
import { useDataSaver } from '@/shared/state/data-saver';
import { useLayoutStore } from '@/shared/state/use-layout-store';
import { useListsStore } from '@/shared/state/use-lists-store';
import { useWatched } from '@/shared/state/use-watched';
import { useColors } from '@/shared/theme/index';
import { BackButton } from '@/shared/ui/back-button';
import { Button, Notice } from '@/shared/ui/controls';
import { DetailsSkeleton } from '@/shared/ui/skeleton/page-skeletons';

import { AddToListSheet } from './add-to-list.sheet';
import { DetailsActionsSection } from './details-actions-section';
import { DetailsArtworksModal, type ArtworkTab } from './details-artworks-modal';
import { DetailsCastSection, type FeaturedCrewPerson } from './details-cast-section';
import { DetailsCollectionSection } from './details-collection-section';
import { DetailsEpisodesSection, type EpisodeRow } from './details-episodes-section';
import { DetailsHeroSection, type Rating, useBackdropHeight } from './details-hero-section';
import { type DetailsInfoRow, DetailsInfoSection } from './details-info-section';
import { DetailsProductionSection } from './details-production-section';
import { DetailsRecommendationsSection } from './details-recommendations-section';
import { DetailsSynopsisSection } from './details-synopsis-section';
import { DetailsTrailerSection, type TrailerItem, TrailerPopupSheet } from './details-trailer-section';
import { DownloadQualityRow } from './download-quality-row';
import { SourceSheet } from './source-sheet';
import { useSeasonDownload } from './use-season-download';
import { type PlayTarget, useSourcePicker } from './use-source-picker';
import { useTitleProgress } from './use-title-progress';

/** How long the backdrop stays before the trailer starts over it. */
const TRAILER_DELAY_MS = 2500;
const HEADER_CONTENT_HEIGHT = 56;

function uniqueCrew(crew: CatalogCrewMember[], jobs: string[]): CatalogCrewMember[] {
  const seen = new Set<number>();
  return crew.filter((member) => {
    if (!jobs.includes(member.job) || seen.has(member.id)) return false;
    seen.add(member.id);
    return true;
  });
}

function formatRuntime(minutes?: number): string | null {
  if (!minutes || minutes <= 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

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
  const colors = useColors();
  const insets = useSafeAreaInsets();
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

  const backdropHeight = useBackdropHeight();
  const headerHeight = insets.top + HEADER_CONTENT_HEIGHT;
  const collapseStart = Math.max(0, backdropHeight - headerHeight - 80);
  const collapseEnd = Math.max(collapseStart + 1, backdropHeight - headerHeight + 24);
  const scrollY = useSharedValue(0);
  const heroVisibleSV = useSharedValue(true);
  const [heroVisible, setHeroVisible] = useState(true);

  const updateHeroVisible = useCallback((visible: boolean) => {
    setHeroVisible((prev) => (prev === visible ? prev : visible));
  }, []);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      const y = event.contentOffset.y;
      scrollY.value = y;
      const visible = y < backdropHeight - 40;
      if (visible !== heroVisibleSV.value) {
        heroVisibleSV.value = visible;
        scheduleOnRN(updateHeroVisible, visible);
      }
    },
  });

  const headerBgStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [collapseStart, collapseEnd], [0, 1], Extrapolation.CLAMP),
  }));

  const headerLogoStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [collapseStart + 20, collapseEnd], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(scrollY.value, [collapseStart + 20, collapseEnd], [12, 0], Extrapolation.CLAMP) },
      { scale: interpolate(scrollY.value, [collapseStart + 20, collapseEnd], [0.92, 1], Extrapolation.CLAMP) },
    ],
  }));

  const trailers: TrailerItem[] = (details.videos?.results ?? [])
    .filter((v) => v.site === 'YouTube')
    .map((v) => ({
      id: v.id,
      key: v.key,
      name: v.name,
      type: v.type,
      publishedAt: v.published_at,
    }));
  const mainTrailer =
    trailers.find((v) => v.type === 'Trailer') ??
    trailers.find((v) => v.type === 'Teaser') ??
    trailers[0] ??
    null;

  const [activeTrailer, setActiveTrailer] = useState<TrailerItem | null>(null);
  const [autoPlayTrailer, setAutoPlayTrailer] = useState(false);
  const [muted, setMuted] = useState(true);
  // On mobile data with data saver on, the backdrop stays a poster and no trailer loads.
  const dataSaving = useDataSaver();
  const trailerAutoplay = useLayoutStore((s) => s.trailerAutoplay) && !dataSaving;
  useEffect(() => {
    const timer = setTimeout(() => setAutoPlayTrailer(true), TRAILER_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  // Only one trailer plays at a time, and none while off-screen, behind a sheet/modal, or while another page is on top.
  const focused = useIsFocused();
  const overlayOpen = activeTrailer !== null || picker.target !== null || addingToList || artworks !== null;
  const background = useTrailerPlayback(
    trailerAutoplay && focused && autoPlayTrailer && heroVisible && !overlayOpen ? (mainTrailer?.key ?? null) : null,
  );
  const popupPlayback = useTrailerPlayback(focused && activeTrailer ? activeTrailer.key : null);

  const load = useListsStore((s) => s.load);
  useEffect(() => void load(), [load]);
  const listItem = { titleId, mediaType: type, title, posterPath: details.poster_path };
  const [watched, toggleWatched] = useWatched(listItem, focused);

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
  // Not released yet: nothing to play, so the button reads "Coming soon" and stays disabled.
  const notReleased = type === 'movie'
    ? (details.release_date ?? '') > today || ['Planned', 'In Production', 'Post Production', 'Rumored'].includes(details.status ?? '')
    : (details.first_air_date ?? '') > today || ['Planned', 'In Production', 'Pending'].includes(details.status ?? '');
  const cachedSources = usePrefetchSources(notReleased ? null : (playTarget?.ref ?? null));
  // A release day in the future is the only date a reminder can be set for.
  const releaseDay = (type === 'movie' ? details.release_date : details.first_air_date) ?? '';
  const reminderKey = `tmdb:${type}:${titleId}`;
  const [reminded, setReminded] = useState(false);
  useEffect(() => {
    if (!notReleased) return;
    void scheduledReminderIds().then((ids) => setReminded(ids.has(reminderIdFor(reminderKey))));
  }, [notReleased, reminderKey]);
  const toggleReminder = async () => {
    if (reminded) {
      await cancelReleaseReminder(reminderKey);
      setReminded(false);
      toast('Reminder removed');
      return;
    }
    const result = await scheduleReleaseReminder(reminderKey, title, releaseDay);
    if (result === 'scheduled') {
      setReminded(true);
      toast(`We'll remind you on ${releaseDay}`);
    } else if (result === 'denied') {
      toast('Allow notifications in your phone settings to get reminders');
    } else {
      toast('This title has no upcoming release date yet');
    }
  };

  const playLabel = notReleased
    ? 'Coming soon'
    : resolvePlayLabel({
        kind: type === 'movie' ? 'movie' : 'series',
        season: playTarget?.meta.season,
        episode: playTarget?.meta.episode,
        progress: playProgress,
        available: playTarget !== null || (type === 'tv' && seasonQuery.isLoading),
      });
  const openToPlay = async (target: PlayTarget) => {
    const { store } = await getPluginManager();
    if (getPreferences(store).showProviderPicker) return picker.open(target);
    return openDirectPlayer(target);
  };
  const play = () => {
    if (playTarget) void openToPlay(playTarget);
  };
  const downloadLabel =
    type === 'tv' && playTarget?.meta.season && playTarget?.meta.episode
      ? `Download S${playTarget.meta.season} E${playTarget.meta.episode}`
      : 'Download';

  const backdrops = details.images?.backdrops ?? [];
  const posters = details.images?.posters ?? [];
  const cast = details.credits?.cast ?? [];
  const crewList = details.credits?.crew ?? [];
  const directors = uniqueCrew(crewList, ['Director']);
  const writers = uniqueCrew(crewList, ['Screenplay', 'Writer', 'Story']);
  const featuredCrew: FeaturedCrewPerson[] = [
    ...directors.slice(0, 1).map((d) => ({ id: d.id, name: d.name, role: 'Director', profile_path: d.profile_path })),
    ...writers
      .filter((w) => !directors.some((d) => d.id === w.id))
      .slice(0, 1)
      .map((w) => ({ id: w.id, name: w.name, role: 'Writer', profile_path: w.profile_path })),
  ];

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
  const duration = formatRuntime(minutes) ?? (
    details.number_of_seasons
      ? `${details.number_of_seasons} ${details.number_of_seasons === 1 ? 'Season' : 'Seasons'}`
      : null
  );
  const ageRating = certification?.certification ?? omdb?.rated ?? null;
  const infoRows: DetailsInfoRow[] = [
    ...(details.status ? [{ label: 'Status', value: details.status }] : []),
    ...(year ? [{ label: 'Release Info', value: year }] : []),
    ...(duration ? [{ label: 'Runtime', value: duration }] : []),
    ...(ageRating ? [{ label: 'Certification', value: ageRating }] : []),
    ...(details.origin_country?.length ? [{ label: 'Origin Country', value: details.origin_country.join(', ') }] : []),
    ...(details.original_language ? [{ label: 'Original Language', value: details.original_language.toUpperCase() }] : []),
  ];

  const recommendations = details.recommendations?.results ?? [];
  const headerLogoAspect = logo?.aspect_ratio || 2.6;
  const headerLogoHeight = 32;
  const headerLogoWidth = Math.min(180, Math.round(headerLogoHeight * headerLogoAspect));

  return (
    <View className="flex-1 bg-screen">
      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 60 }}
        scrollEventThrottle={16}
        onScroll={onScroll}
      >
        <DetailsHeroSection
          title={title}
          backdropUri={tmdbImageUrl(details.backdrop_path ?? details.poster_path, 'w1280')}
          logo={logoUri ? { uri: logoUri, aspect: logo?.aspect_ratio || 2.5 } : null}
          meta={[year, duration]}
          ageRating={ageRating}
          ratings={ratings}
          showHeaderButtons={false}
          trailer={mainTrailer && trailerAutoplay ? { playback: background, muted, toggleMute: () => setMuted((v) => !v) } : undefined}
          onShare={() => void Share.share({ title, message: `Watch "${title}" on Nuvstream!` })}
          onOpenGallery={backdrops.length + posters.length > 0 ? () => setArtworks('backdrops') : undefined}
          onOpenTrailer={mainTrailer ? () => setActiveTrailer(mainTrailer) : undefined}
        />
        <DetailsActionsSection
          onPlay={play}
          playLabel={playLabel}
          playDisabled={notReleased || playTarget === null}
          pinned={
            notReleased ? (
              <Pressable
                onPress={() => {
                  haptic();
                  void toggleReminder();
                }}
                disabled={releaseDay === ''}
                accessibilityRole="button"
                accessibilityLabel={reminded ? 'Remove release reminder' : 'Remind me when it is out'}
                accessibilityState={{ selected: reminded, disabled: releaseDay === '' }}
                className={`h-[52px] w-[52px] items-center justify-center rounded-full active:opacity-75 ${
                  reminded ? 'bg-primary' : 'bg-grouped-card'
                } ${releaseDay === '' ? 'opacity-50' : ''}`}
              >
                <BellIcon
                  size={22}
                  color={reminded ? colors.primaryForeground : colors.foreground}
                  fill={reminded ? colors.primaryForeground : 'none'}
                />
              </Pressable>
            ) : null
          }
          secondaryActions={[
            // Nothing to have watched before the release day.
            ...(notReleased
              ? []
              : [
                  {
                    key: 'watched',
                    label: watched ? 'Mark as unwatched' : 'Mark as watched',
                    icon: EyeIcon,
                    active: watched,
                    onPress: toggleWatched,
                  },
                ]),
            { key: 'list', label: 'Add to list', icon: PlusIcon, onPress: () => setAddingToList(true) },
          ]}
        />
        {!notReleased && playTarget ? (
          <DownloadQualityRow
            target={playTarget}
            label={downloadLabel}
            record={findDownload(downloads, playTarget.ref)}
            onPlayDownload={playDownload}
            sourcesState={cachedSources}
            onRetry={() => void prefetchSources(playTarget.ref, { force: true })}
          />
        ) : null}
        <DetailsSynopsisSection
          overview={details.overview}
          directors={directors}
          writers={writers}
          director={omdb?.director}
          writer={omdb?.writer}
        />
        <DetailsProductionSection companies={details.production_companies ?? []} />
        {type === 'tv' ? (
          <DetailsEpisodesSection
            seasons={seasons.map((s) => ({ number: s.season_number, name: `Season ${s.season_number}` }))}
            selectedSeason={season}
            onSelectSeason={setPickedSeason}
            episodes={episodes}
            loading={seasonQuery.isLoading}
            progress={progress}
            onOpen={(target) => void openToPlay(target)}
            download={{
              progress: seasonDownload.progress,
              label: 'Download season',
              onPress: () => seasonDownload.confirm(aired),
              onStop: seasonDownload.stop,
              qualityPicker: seasonDownload.qualityPicker,
            }}
          />
        ) : null}
        {collection ? <DetailsCollectionSection collection={collection} currentTitleId={titleId} /> : null}
        {featuredCrew.length + cast.length > 0 ? (
          <View className="mt-7">
            <View className="mb-3 flex-row items-center px-4">
              <View className="mr-2.5 h-5 w-1 rounded-full bg-primary" />
              <Text className="font-t3-bold text-lg text-foreground">Cast</Text>
            </View>
            <DetailsCastSection cast={cast} featuredCrew={featuredCrew} />
          </View>
        ) : null}
        {trailers.length > 0 ? (
          <DetailsTrailerSection
            trailers={trailers}
            onSelect={setActiveTrailer}
          />
        ) : null}
        <DetailsInfoSection heading={type === 'tv' ? 'Show Details' : 'Movie Details'} rows={infoRows} />
        {recommendations.length > 0 ? (
          <View className="mt-7">
            <View className="mb-3 flex-row items-center px-4">
              <View className="mr-2.5 h-5 w-1 rounded-full bg-primary" />
              <Text className="font-t3-bold text-lg text-foreground">More Like This</Text>
            </View>
            <DetailsRecommendationsSection items={recommendations} type={type} />
          </View>
        ) : null}
      </Animated.ScrollView>

      {/* Sticky transparent header: docks the logo/title smoothly as the hero scrolls away. */}
      <View
        pointerEvents="box-none"
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: headerHeight }}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: colors.screen, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
            headerBgStyle,
          ]}
        />
        <View
          pointerEvents="box-none"
          className="flex-row items-center justify-between px-4"
          style={{ marginTop: insets.top, height: HEADER_CONTENT_HEIGHT }}
        >
          <BackButton />

          <Animated.View
            pointerEvents="none"
            className="mx-3 flex-1 items-center justify-center"
            style={headerLogoStyle}
          >
            {logoUri ? (
              <Image
                source={logoUri}
                contentFit="contain"
                style={{ width: headerLogoWidth, height: headerLogoHeight }}
                accessibilityLabel={title}
              />
            ) : (
              <Text numberOfLines={1} className="font-t3-bold text-base text-foreground">
                {title}
              </Text>
            )}
          </Animated.View>

          <View className="flex-row items-center gap-2">
            {mainTrailer && trailerAutoplay && heroVisible ? (
              <Pressable
                onPress={() => setMuted((v) => !v)}
                accessibilityRole="button"
                accessibilityLabel={muted ? 'Unmute trailer' : 'Mute trailer'}
                className="h-10 w-10 items-center justify-center rounded-full bg-black/45 active:opacity-80"
              >
                {muted ? <VolumeOffIcon size={19} color="#ffffff" /> : <VolumeIcon size={19} color="#ffffff" />}
              </Pressable>
            ) : null}
            {backdrops.length + posters.length > 0 ? (
              <Pressable
                onPress={() => setArtworks('backdrops')}
                accessibilityRole="button"
                accessibilityLabel="Image gallery"
                className="h-10 w-10 items-center justify-center rounded-full bg-black/45 active:opacity-80"
              >
                <ImagesIcon size={19} color="#ffffff" />
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>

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
