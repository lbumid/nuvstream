import engine, { type ExoPlayerEvents, MpvView } from '@engine';
import { type EventEmitter, useEvent, useEventListener } from 'expo';
import * as Brightness from 'expo-brightness';
import { NavigationBar } from 'expo-navigation-bar';
import { router } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, type VideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, SlideInDown, SlideInUp, SlideOutDown, SlideOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AudioLinesIcon,
  BookmarkIcon,
  CaptionsIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  FastForwardIcon,
  GaugeIcon,
  type Icon,
  InfoIcon,
  LayersIcon,
  ListVideoIcon,
  LockIcon,
  LockOpenIcon,
  PauseIcon,
  PlayIcon,
  RatioIcon,
  RewindIcon,
  RotateCcwIcon,
  RotateCwIcon,
  SkipForwardIcon,
  XIcon,
} from '@/shared/ui/icons';
import { haptic } from '@/shared/ui/haptics';
import { AudioPanel } from '@/features/player/audio-panel';
import { ActionButton, type Choice, IconButton, SidePanel } from '@/features/player/parts';
import { EpisodesPanel } from '@/features/player/episodes-panel';
import { LevelBar, type LevelBarHandle } from '@/features/player/level-bar';
import { FeedbackPill, NextEpisodeCard, ParentalGuide, SkipButton } from '@/features/player/overlays';
import { PlayerGestures } from '@/features/player/player-gestures';
import { SubtitleStylePanel } from '@/features/player/subtitle-style-panel';
import { SourcesPanel, type SubtitleRow } from '@/features/player/sources-panel';
import { ErrorScreen, OpeningScreen, PauseScreen } from '@/features/player/screens';
import { type InfoSection, StreamInfoPanel } from '@/features/player/stream-info-panel';
import { Timeline } from '@/features/player/timeline';
import { toast } from '@/shared/ui/toast';
import { recordErrorReport, sendReportToAiAgent } from '@/shared/services/errorReports/platform';
import {
  type Drag,
  RESIZE_LABELS,
  RESIZE_MODES,
  type ResizeMode,
  SKIP_RESET_MS,
  SKIP_SECONDS,
  draggedLevel,
  nextResizeMode,
  nextSpeed,
  swipeSeconds,
  volumeStart,
} from '@/shared/services/player/gestures';
import { type Chapter, chapterAt } from '@/shared/services/player/chapters';
import { findNextEpisode, findSourcesToPlay } from '@/shared/services/player/episodes';
import { loadChapters } from '@/shared/services/player/load-chapters';
import { fetchParentalWarnings, type ParentalWarning } from '@/shared/services/player/parental-guide';
import { atEpisode, type EpisodeItem, episodeLine } from '@/shared/services/player/series';
import { splitSeason } from '@/shared/services/player/anime-skip';
import { loadAnimeSegments } from '@/shared/services/player/load-anime-segments';
import { loadSegments } from '@/shared/services/player/load-segments';
import { loadAddonSubtitles } from '@/shared/services/player/load-subtitle-addons';
import { loadSubtitleText } from '@/shared/services/player/load-subtitle';
import { activeSegment, chapterSegments, mergeSegments, nextEpisodeDue, type Segment, skipLabel } from '@/shared/services/player/skip';
import type { PlayerPreferences } from '@/shared/services/player/preferences';
import { getSubtitleAddons } from '@/shared/services/player/subtitle-addons';
import { findSubtitleDelay } from '@/shared/services/player/subtitle-sync';
import { useMpvPlayer } from '@/shared/services/player/use-mpv-player';
import { usePreferences } from '@/shared/services/player/use-preferences';
import {
  createPlaybackSession,
  selectSource,
  buildExpoVideoSource,
  formatTime,
  type PlaybackSession,
} from '@/shared/services/player/playback-session';
import {
  LONG_STALL_MS,
  START_TIMEOUT_MS,
  addStall,
  fallbackSession,
  isNetworkError,
  lowerQualityIndex,
  sameQualityFasterIndex,
} from '@/shared/services/player/recovery';
import { getResumePosition, saveResumePosition } from '@/shared/services/player/resume-store';
import { takePendingPlaybackSession } from '@/shared/services/player/session-bridge';
import { findLanguage, languageName, numberRepeats } from '@/shared/services/player/languages';
import { hasPreferredMatch, rankSourcesForPlay } from '@/shared/services/player/stream-selector';
import { EmbeddedSubtitleOverlay, SubtitleOverlay } from '@/features/player/subtitle-overlay';
import { type Cue, isStyledSubtitle, parseSubtitles } from '@/shared/services/player/subtitles';
import { saveWatchProgress, tmdbMediaKey } from '@/shared/services/library/watch-progress.repository';
import { getDatabase, getPluginManager } from '@/shared/services/plugins/platform';
import { sourceDedupeKey } from '@/shared/services/sources/normalize';
import type { SubtitleTrack , StreamSource } from '@/shared/services/sources/types';
import { prefetchSources, sourceCache } from '@/shared/services/sources/use-source-cache';
import { extractMediaIds, isResumableProgress } from '@/shared/services/sync/media-ids';
import { readSyncedProgress, scrobbler } from '@/shared/services/sync/service';
import { P2P_CONSENT } from '@/shared/services/torrent/settings';
import { torrentStatus } from '@/shared/services/torrent/status';
import { useTorrent } from '@/shared/services/torrent/use-torrent';
import { Pressable } from '@/shared/ui/pressable';

const ENTER_MS = 250;
const EXIT_MS = 200;
const slideIn = (anim: typeof SlideInUp) => anim.duration(ENTER_MS).easing(Easing.out(Easing.cubic));
const slideOut = (anim: typeof SlideOutUp) => anim.duration(EXIT_MS).easing(Easing.in(Easing.cubic));

const HIDE_MS = 3500;
const LOCK_REVEAL_MS = 2000;
const PAUSE_SCREEN_MS = 5000;
const MESSAGE_MS = 900;
/** Seconds the next episode card counts down before playing on. */
const NEXT_COUNTDOWN = 3;
const STILL_WATCHING_SECONDS = 60;
const STILL_WATCHING_AFTER = 3;
const NOTICE_MS = 3000;
/** A wait this soon after a seek is the seek's, not the network's. */
const SEEK_GRACE_MS = 4000;
const RESIZE_KEY = 'player_resize';
const SUBTITLE_KEY = 'player_subtitle_language';
const AUDIO_KEY = 'player_audio_language';
/** Stored when "No subtitles" was the last choice. */
const SUBTITLES_OFF = 'off';

/** `held` messages stay until the finger lifts. */
type Message = { text: string; icon?: Icon; color?: string; held?: boolean; long?: boolean };

/** Waits for the settings, because some only apply to a player as it is made. */
export default function PlayerScreen() {
  const [preferences, updatePreferences, loaded] = usePreferences();
  return loaded ? <Player preferences={preferences} updatePreferences={updatePreferences} /> : <View className="flex-1 bg-black" />;
}

const playerOptions = (preferences: PlayerPreferences, audioDelay: number, subtitleDelay: number) => ({
  gainDb: preferences.gainDb,
  nightMode: preferences.nightMode,
  audioDelayMs: audioDelay,
  subtitleDelayMs: Math.round(subtitleDelay * 1000),
  channels: preferences.channels,
  styledSubtitles: preferences.styledSubtitles,
  // Styled subtitles keep their own sizes, relative to one another.
  styledSubtitleScale: preferences.subtitleSize / 18,
  drawsCues: true,
  bufferSeconds: preferences.bufferSeconds,
});

function Player({
  preferences,
  updatePreferences,
}: {
  preferences: PlayerPreferences;
  updatePreferences(change: Partial<PlayerPreferences>): void;
}) {
  const insets = useSafeAreaInsets();
  const [session, setSession] = useState<PlaybackSession | null>(() => takePendingPlaybackSession());
  const [errorText, setErrorText] = useState<string | null>(null);
  const [initialAttempt, setInitialAttempt] = useState(0);
  const [initialError, setInitialError] = useState<string | null>(null);
  const [subtitleTrack, setSubtitleTrack] = useState<SubtitleTrack | null>(null);
  const [cues, setCues] = useState<Cue[]>([]);
  /** Remembered languages, null until the store has been read. */
  const [preferred, setPreferred] = useState<{ subtitle: string | null; audio: string | null } | null>(null);
  /** Which of them have been applied to the current source. */
  const autoSelected = useRef({ subtitle: false, audio: false });

  const [controls, setControls] = useState(true);
  const [locked, setLocked] = useState(false);
  const [panel, setPanel] = useState<'sources' | 'audio' | 'episodes' | 'chapters' | 'info' | 'style' | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [scrub, setScrub] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(false);
  const [subtitleDelay, setSubtitleDelay] = useState(0);
  /** The device the sound plays on, whose delay is remembered. */
  const [audioOutput, setAudioOutput] = useState(() => engine.getAudioOutput() ?? 'unknown');
  const audioDelay = preferences.audioDelays[audioOutput] ?? 0;
  // Has to happen before the player below is made.
  useState(() => engine.setPlayerOptions(playerOptions(preferences, audioDelay, 0)));
  const [moreActions, setMoreActions] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [resize, setResize] = useState<ResizeMode>('contain');
  const [pip, setPip] = useState(false);
  const [started, setStarted] = useState(false);
  const [pauseScreen, setPauseScreen] = useState(false);
  const levelBar = useRef<LevelBarHandle>(null);
  /** The exact levels of the last swipes, null until known. */
  const levels = useRef<{ brightness: number | null; volume: number | null }>({ brightness: null, volume: null });
  const volumeSteps = useRef(engine.getMediaVolumeSteps());
  /** Bumped by every touch, to restart the timer that hides the controls. */
  const [activity, setActivity] = useState(0);

  const activeSource = session?.sources[session.activeIndex] ?? null;
  const torrent = useTorrent(activeSource);
  // A torrent is played from the engine's local address, once that exists.
  const playable = !activeSource
    ? null
    : !torrent.isTorrent
      ? activeSource
      : torrent.url
        ? { ...activeSource, url: torrent.url, type: 'unknown' as const }
        : null;

  const slot = session ? `${session.resumeKey}:${session.activeIndex}` : '';
  /** The source that the usual player could not play, so that the other one has a go. */
  const [swappedFor, setSwappedFor] = useState<string | null>(null);
  const usesMpv = (preferences.engine === 'mpv') !== (swappedFor === slot);
  if (playable?.clearKeys) engine.setClearKeys(playable.url, playable.clearKeys);

  const videoSource = playable
    ? {
        ...buildExpoVideoSource(playable),
        useCaching: preferences.cacheMb > 0 && !torrent.isTorrent && /^https?:/.test(playable.url),
        metadata: { title: session!.info.title, artist: session!.info.episodeLine ?? undefined, artwork: session!.info.posterUrl ?? undefined },
        // Two providers can return the same link. This still makes switching between them reload.
        slot,
      }
    : null;
  /** Where the next source to load should start. */
  const resumeAt = useRef(session?.positionSeconds ?? 0);

  const exoPlayer = useVideoPlayer(
    usesMpv ? null : videoSource,
    (p) => {
      p.bufferOptions = { preferredForwardBufferDuration: preferences.bufferSeconds };
      p.timeUpdateEventInterval = 0.25;
      p.showNowPlayingNotification = true;
      p.playbackRate = speed;
      if (session && session.positionSeconds > 0) p.currentTime = session.positionSeconds;
      p.play();
    },
  );
  const mpvPlayer = useMpvPlayer(usesMpv && playable ? { url: playable.url, headers: playable.headers, slot } : null, () => {
    const start = resumeAt.current;
    resumeAt.current = 0;
    return start;
  });
  // MPV's player has the same properties and events, as far as this screen uses them.
  const player = (mpvPlayer ?? exoPlayer) as VideoPlayer;

  // Changing the source reuses the player, so the setup above does not run again.
  useEventListener(player, 'sourceLoad', () => {
    if (resumeAt.current > 0) player.currentTime = resumeAt.current;
    resumeAt.current = 0;
    player.play();
  });

  const statusEvent = useEvent(player, 'statusChange', { status: player.status });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const time = useEvent(player, 'timeUpdate', {
    currentTime: player.currentTime,
    currentLiveTimestamp: null,
    currentOffsetFromLive: null,
    bufferedPosition: player.bufferedPosition,
  });
  const duration = player.duration > 0 ? player.duration : 0;
  const position = scrub ?? time.currentTime;
  const loading = statusEvent.status === 'loading' || statusEvent.status === 'idle';
  const failure = torrent.error ?? errorText;
  /** Set while another source is being looked for, so the error screen stays away. */
  const [recovering, setRecovering] = useState(false);
  const playing = session?.sources[session.activeIndex];
  const mediaTitle = session?.info.title;

  // A player that has failed may report 0, so the last position seen is kept.
  const lastPosition = useRef(session?.positionSeconds ?? 0);
  if (started && !failure && time.currentTime > 0) lastPosition.current = time.currentTime;
  const lastDuration = useRef(0);
  const currentPosition = useCallback(() => (player.currentTime > 0 ? player.currentTime : lastPosition.current), [player]);

  const swapPlayer = useCallback(() => {
    resumeAt.current = currentPosition();
    setStarted(false);
    setSwappedFor(slot);
    setMessage({ text: `Trying ${usesMpv ? 'ExoPlayer' : 'the MPV player'}…`, long: true });
  }, [currentPosition, slot, usesMpv]);
  useEventListener(exoPlayer as unknown as EventEmitter<ExoPlayerEvents>, 'videoUnsupported', () => {
    if (preferences.engine === 'auto' && swappedFor !== slot) swapPlayer();
  });

  /** The status last acted on, so that a player's error is not blamed on the next one. */
  const handledStatus = useRef<unknown>(null);
  useEffect(() => {
    if (handledStatus.current === statusEvent) return;
    handledStatus.current = statusEvent;
    if (statusEvent.status === 'error') {
      // Another player cannot reach a dead link either, but may well read what this one cannot.
      const mayHelp = usesMpv ? preferences.engine === 'mpv' : preferences.engine === 'auto' && !isNetworkError(engine.getPlayerErrorCode());
      if (mayHelp && swappedFor !== slot) return swapPlayer();
      const msg = statusEvent.error?.message ?? 'Playback failed for this source.';
      setErrorText(msg);
      recordErrorReport({
        category: 'playback_error',
        error: statusEvent.error ?? msg,
        context: {
          screen: 'player',
          operation: 'video_playback',
          pluginId: playing?.pluginId,
          pluginName: playing?.provider,
          mediaTitle,
        },
      });
    } else if (statusEvent.status === 'readyToPlay') {
      setErrorText(null);
      setStarted(true);
    }
  }, [mediaTitle, playing?.pluginId, playing?.provider, statusEvent, usesMpv, swappedFor, slot, preferences.engine, swapPlayer]);

  const initialBrightness = useRef({
    remember: preferences.rememberBrightness,
    value: preferences.brightness,
  });
  // Landscape without system bars, and the brightness goes back to the phone's own afterwards.
  useEffect(() => {
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => undefined);
    NavigationBar.setHidden(true);
    const { remember, value } = initialBrightness.current;
    if (remember && value >= 0) {
      levels.current.brightness = value;
      void Brightness.setBrightnessAsync(value).catch(() => undefined);
    }
    // Read ahead, so the first brightness swipe can start at once.
    void Brightness.getBrightnessAsync()
      .then((level) => (levels.current.brightness ??= level))
      .catch(() => undefined);
    const outputs = engine.addListener('onAudioOutputChange', ({ output }) => setAudioOutput(output ?? 'unknown'));
    void getPluginManager().then((m) => {
      const saved = m.store.getSetting(RESIZE_KEY) as ResizeMode | null;
      if (saved && RESIZE_MODES.includes(saved)) setResize(saved);
      setPreferred({ subtitle: m.store.getSetting(SUBTITLE_KEY), audio: m.store.getSetting(AUDIO_KEY) });
    });
    return () => {
      outputs.remove();
      // Trailers play without the viewer's sound and subtitle settings.
      engine.setPlayerOptions({});
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => undefined);
      NavigationBar.setHidden(false);
      void Brightness.restoreSystemBrightnessAsync().catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    if (!controls || locked || panel || scrub !== null || !isPlaying || loading) return;
    const timer = setTimeout(() => setControls(false), HIDE_MS);
    return () => clearTimeout(timer);
  }, [controls, locked, panel, scrub, isPlaying, loading, activity]);

  useEffect(() => {
    if (!controls || !locked) return;
    const timer = setTimeout(() => setControls(false), LOCK_REVEAL_MS);
    return () => clearTimeout(timer);
  }, [controls, locked, activity]);

  useEffect(() => {
    setPauseScreen(false);
    if (!preferences.pauseScreen || isPlaying || loading || !started || panel || locked || scrub !== null) return;
    const timer = setTimeout(() => {
      setControls(false);
      setPauseScreen(true);
    }, PAUSE_SCREEN_MS);
    return () => clearTimeout(timer);
  }, [preferences.pauseScreen, isPlaying, loading, started, panel, locked, scrub, activity]);

  useEffect(() => {
    if (!message || message.held) return;
    const timer = setTimeout(() => setMessage(null), message.long ? NOTICE_MS : MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [message]);

  const touch = useCallback(() => setActivity((n) => n + 1), []);
  const wasPlaying = useRef(false);
  const closePanel = useCallback(() => {
    setPanel(null);
    if (wasPlaying.current) player.play();
    wasPlaying.current = false;
    touch();
  }, [player, touch]);

  // Back closes a panel first, and does nothing while locked.
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (panel) closePanel();
      else if (locked) setControls(true);
      else return false;
      return true;
    });
    return () => listener.remove();
  }, [panel, locked, closePanel]);

  useEffect(() => {
    engine.setPlayerOptions(playerOptions(preferences, audioDelay, subtitleDelay));
  }, [preferences, audioDelay, subtitleDelay]);

  /** Whether a subtitle file is being drawn by the player itself, with its own look. */
  const [styledFile, setStyledFile] = useState(false);
  useEffect(() => {
    setCues([]);
    setStyledFile(false);
    if (!subtitleTrack) return;
    let active = true;
    let drawn = false;
    loadSubtitleText(subtitleTrack)
      .then((text) => {
        if (!active) return;
        const parsed = parseSubtitles(text);
        if (parsed.length === 0) throw new Error('unsupported format');
        setCues(parsed);
        if (!preferences.styledSubtitles || !isStyledSubtitle(text)) return;
        if (mpvPlayer) mpvPlayer.setStyledSubtitle(text);
        else if (!engine.setStyledSubtitle(text)) return;
        drawn = true;
        setStyledFile(true);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setSubtitleTrack(null);
        setMessage({ text: `Could not load subtitles: ${err instanceof Error ? err.message : String(err)}` });
      });
    return () => {
      active = false;
      if (!drawn) return;
      if (mpvPlayer) mpvPlayer.setStyledSubtitle(null);
      else engine.setStyledSubtitle(null);
    };
  }, [subtitleTrack, mpvPlayer, preferences.styledSubtitles]);

  const { availableSubtitleTracks } = useEvent(player, 'availableSubtitleTracksChange', {
    availableSubtitleTracks: player.availableSubtitleTracks,
  });
  const { availableAudioTracks } = useEvent(player, 'availableAudioTracksChange', {
    availableAudioTracks: player.availableAudioTracks,
  });
  const { addonSubtitles, addonsDone } = useAddonSubtitles(session);
  useEffect(() => {
    if (!preferred || !started) return;
    if (!autoSelected.current.subtitle && preferred.subtitle) {
      const off = preferred.subtitle === SUBTITLES_OFF;
      const find = (language: string) => {
        const fromSource = findLanguage(activeSource?.subtitles ?? [], language);
        const embedded = fromSource ? null : findLanguage(availableSubtitleTracks, language);
        const external = fromSource ?? (embedded ? null : findLanguage(addonSubtitles, language));
        return external || embedded ? { external, embedded } : null;
      };
      const none = { external: null, embedded: null };
      // The second language waits until everything has been searched for the first.
      const found = off ? none : (find(preferred.subtitle) ?? (addonsDone && preferences.secondSubtitle ? find(preferences.secondSubtitle) : null));
      setSubtitleTrack((found ?? none).external);
      player.subtitleTrack = (found ?? none).embedded;
      autoSelected.current.subtitle = found !== null;
    }
    if (!autoSelected.current.audio && preferred.audio && availableAudioTracks.length > 0) {
      const second = preferences.secondAudio ? findLanguage(availableAudioTracks, preferences.secondAudio) : null;
      const track = findLanguage(availableAudioTracks, preferred.audio) ?? second;
      if (track) player.audioTrack = track;
      autoSelected.current.audio = true;
    }
  }, [preferred, started, availableSubtitleTracks, availableAudioTracks, activeSource, addonSubtitles, addonsDone, preferences.secondSubtitle, preferences.secondAudio, player]);

  const [chapters, setChapters] = useState<Chapter[]>([]);
  // HLS and DASH have no chapters to read.
  const chapterUrl = playable && playable.type !== 'hls' && playable.type !== 'dash' ? playable.url : null;
  useEffect(() => {
    setChapters([]);
    if (!chapterUrl || !started) return;
    const controller = new AbortController();
    void loadChapters(chapterUrl, activeSource?.headers ?? {}, controller.signal).then((found) => {
      if (!controller.signal.aborted) setChapters(found);
    });
    return () => controller.abort();
  }, [chapterUrl, started, activeSource]);

  const [warnings, setWarnings] = useState<ParentalWarning[]>([]);
  const imdbId = session?.info.imdbId;
  useEffect(() => {
    setWarnings([]);
    if (!imdbId) return;
    const controller = new AbortController();
    void fetchParentalWarnings(imdbId, controller.signal).then((found) => {
      if (!controller.signal.aborted) setWarnings(found);
    });
    return () => controller.abort();
  }, [imdbId]);

  // Shown once per title, when it first plays.
  const [guide, setGuide] = useState(false);
  const guideShownFor = useRef<string | null>(null);
  useEffect(() => {
    if (!preferences.parentalGuide || !isPlaying || warnings.length === 0 || !imdbId || guideShownFor.current === imdbId) return;
    guideShownFor.current = imdbId;
    setGuide(true);
  }, [preferences.parentalGuide, isPlaying, warnings, imdbId]);

  const series = session?.info.series;
  const hasSeries = Boolean(series);
  const episodeNumbers = series && series.kind !== 'cloudstream' ? `${episodeOf(series).season}:${episodeOf(series).episode}` : null;
  const [introDb, setIntroDb] = useState<Segment[]>([]);
  useEffect(() => {
    setIntroDb([]);
    // Without its season and episode, a show's times cannot be told apart.
    if (!imdbId || (hasSeries && !episodeNumbers)) return;
    const [season, episode] = episodeNumbers?.split(':').map(Number) ?? [];
    const controller = new AbortController();
    void loadSegments(imdbId, episodeNumbers ? { season: season!, episode: episode! } : null, controller.signal).then((found) => {
      if (!controller.signal.aborted) setIntroDb(found);
    });
    return () => controller.abort();
  }, [imdbId, hasSeries, episodeNumbers]);
  const animeTimes = useAnimeSegments(session, preferences.animeSkip, preferences.animeSkipClientId);
  // The video's own chapters are exact, so they go before times made for another cut of it.
  const segments = mergeSegments(introDb, chapterSegments(chapters, duration), animeTimes);
  const [nextEpisode, setNextEpisode] = useState<EpisodeItem | null>(null);
  /** The search for the next episode's sources, while one is running. */
  const nextSearch = useRef<AbortController | null>(null);
  const [findingNext, setFindingNext] = useState(false);
  const cancelNext = useCallback(() => {
    nextSearch.current?.abort();
    nextSearch.current = null;
    setFindingNext(false);
  }, []);
  useEffect(() => {
    setNextEpisode(null);
    if (!series) return;
    let active = true;
    findNextEpisode(series)
      .then((item) => active && setNextEpisode(item))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [series]);
  useEffect(() => cancelNext, [cancelNext]);

  const persistPosition = useCallback(async () => {
    if (!session) return;
    try {
      const manager = await getPluginManager();
      // Before the video loads the position is 0, which must not replace the saved one.
      if (player.currentTime <= 0) return;
      saveResumePosition(manager.store, session.resumeKey, player.currentTime);
      const mediaKey = session.info.library?.mediaKey ?? tmdbMediaKey(session.resumeKey);
      if (mediaKey && player.duration > 0) {
        saveWatchProgress(await getDatabase(), {
          resumeKey: session.resumeKey,
          mediaKey,
          title: session.info.title,
          posterUrl: session.info.posterUrl ?? null,
          episodeLine: session.info.episodeLine ?? null,
          pluginId: session.info.library?.pluginId ?? null,
          pageUrl: session.info.library?.pageUrl ?? null,
          provider: session.info.library?.provider ?? null,
          position: player.currentTime,
          duration: player.duration,
          updatedAt: Date.now(),
        });
      }
    } catch {
      // Best-effort resume save.
    }
  }, [session, player]);

  useEffect(() => {
    const id = setInterval(() => void persistPosition(), 10_000);
    return () => {
      clearInterval(id);
      void persistPosition();
    };
  }, [persistPosition]);

  const syncStateRef = useRef<{ media: ReturnType<typeof extractMediaIds>; position: number; duration: number }>({
    media: null,
    position: 0,
    duration: 0,
  });

  const close = useCallback(() => {
    void persistPosition();
    if (syncStateRef.current.media && syncStateRef.current.duration > 0) {
      void scrobbler.stop(syncStateRef.current.media, syncStateRef.current.position, syncStateRef.current.duration);
    }
    router.back();
  }, [persistPosition]);

  const seekedAt = useRef(0);
  const seekTo = useCallback(
    (seconds: number) => {
      seekedAt.current = Date.now();
      player.currentTime = Math.min(duration || seconds, Math.max(0, seconds));
    },
    [player, duration],
  );

  // Repeated double taps add up into one figure.
  const skips = useRef({ total: 0, time: 0 });
  const skip = (seconds: number) => {
    const now = Date.now();
    const same = now - skips.current.time < SKIP_RESET_MS && Math.sign(skips.current.total) === Math.sign(seconds);
    skips.current = { total: (same ? skips.current.total : 0) + seconds, time: now };
    seekedAt.current = Date.now();
    player.seekBy(seconds);
    const total = skips.current.total;
    setMessage({ text: `${total > 0 ? '+' : '−'}${Math.abs(total)}s`, icon: total > 0 ? FastForwardIcon : RewindIcon });
  };

  const drag = useRef({ level: 0, applied: -1, position: 0, seconds: 0 });
  const onDragStart = (kind: Drag) => {
    drag.current = { level: 0, applied: -1, position: player.currentTime, seconds: 0 };
    if (kind === 'volume') {
      drag.current.level = volumeStart(engine.getMediaVolume(), levels.current.volume, volumeSteps.current);
    }
    if (kind === 'brightness') drag.current.level = levels.current.brightness ?? 0.5;
  };
  const onDrag = (kind: Drag, dx: number, dy: number, width: number, height: number) => {
    if (kind === 'seek') {
      if (!duration) return;
      const seconds = swipeSeconds(dx, width, duration, drag.current.position);
      drag.current.seconds = seconds;
      setMessage({
        text: `${formatTime(drag.current.position + seconds)}  ${seconds >= 0 ? '+' : '−'}${Math.abs(seconds)}s`,
        icon: seconds >= 0 ? FastForwardIcon : RewindIcon,
        color: seconds >= 0 ? '#4ade80' : '#fb923c',
        held: true,
      });
      return;
    }
    const level = draggedLevel(drag.current.level, dy, height);
    levels.current[kind] = level;
    levelBar.current?.show(kind, level);
    // The bar follows the finger; the phone is only told when its own step changes.
    const step = Math.round(level * (kind === 'volume' ? volumeSteps.current : 255));
    if (step === drag.current.applied) return;
    drag.current.applied = step;
    if (kind === 'volume') engine.setMediaVolume(level);
    else void Brightness.setBrightnessAsync(level).catch(() => undefined);
  };
  const onDragEnd = (kind: Drag) => {
    if (kind !== 'seek') {
      levelBar.current?.release();
      if (kind === 'brightness' && preferences.rememberBrightness) updatePreferences({ brightness: levels.current.brightness ?? -1 });
      return;
    }
    setMessage((shown) => shown && { ...shown, held: false });
    if (drag.current.seconds !== 0) seekTo(drag.current.position + drag.current.seconds);
  };

  const onHold = (active: boolean) => {
    if (active) haptic();
    player.playbackRate = active ? preferences.holdSpeed : speed;
    setMessage(active ? { text: `${preferences.holdSpeed}x`, icon: GaugeIcon, held: true } : null);
  };

  const cycleSpeed = () => {
    const next = nextSpeed(speed);
    setSpeed(next);
    player.playbackRate = next;
    setMessage({ text: `Speed ${next}x`, icon: GaugeIcon });
    touch();
  };

  const cycleResize = () => {
    const next = nextResizeMode(resize);
    setResize(next);
    setMessage({ text: RESIZE_LABELS[next], icon: RatioIcon });
    void getPluginManager().then((m) => m.store.setSetting(RESIZE_KEY, next));
    touch();
  };

  const switchTo = useCallback(
    (next: NonNullable<typeof session>) => {
      cancelNext();
      setErrorText(null);
      setStarted(false);
      setSubtitleTrack(null);
      setSubtitleDelay(0);
      autoSelected.current = { subtitle: false, audio: false };
      resumeAt.current = next.positionSeconds;
      lastPosition.current = next.positionSeconds;
      stalls.current = [];
      setSession(next);
    },
    [cancelNext],
  );

  // Trakt/Simkl scrobbling (event-driven only: start, pause, stop, end) and remote resume.
  const syncMedia = extractMediaIds(session?.info);
  // Until the current source has started, the player may still report the previous one's duration.
  if (started && duration > 0) lastDuration.current = duration;
  syncStateRef.current = {
    media: syncMedia,
    position: currentPosition(),
    duration: started && duration > 0 ? duration : lastDuration.current,
  };
  const hasDuration = duration > 0;

  const remoteResumeApplied = useRef(new Set<string>());
  useEffect(() => {
    if (!session || !started || duration <= 0 || session.positionSeconds > 0) return;
    if (remoteResumeApplied.current.has(session.resumeKey)) return;
    remoteResumeApplied.current.add(session.resumeKey);
    let active = true;
    void readSyncedProgress(session.resumeKey).then((synced) => {
      if (!active || !synced || !isResumableProgress(synced.progress)) return;
      if (player.currentTime > 5) return;
      const target = (synced.progress / 100) * duration;
      player.currentTime = target;
      lastPosition.current = target;
      const serviceName = synced.service === 'trakt' ? 'Trakt' : 'Simkl';
      setMessage({ text: `Resumed from ${serviceName} (${Math.round(synced.progress)}%)`, long: true });
    });
    return () => {
      active = false;
    };
  }, [session, started, duration, player]);

  const scrobbleMediaKey = syncMedia
    ? `${syncMedia.kind}:${syncMedia.imdbId ?? syncMedia.tmdbId}:${syncMedia.kind === 'episode' ? `${syncMedia.season}x${syncMedia.episode}` : ''}`
    : null;
  useEffect(() => {
    const { media, position: pos, duration: dur } = syncStateRef.current;
    if (!media || !started || !hasDuration || dur <= 0) return;
    if (isPlaying) {
      void scrobbler.start(media, pos, dur);
    } else {
      void scrobbler.pause(media, pos, dur);
    }
  }, [scrobbleMediaKey, started, isPlaying, hasDuration]);

  useEffect(() => {
    return () => {
      const { media, position: pos, duration: dur } = syncStateRef.current;
      if (media && dur > 0) {
        void scrobbler.stop(media, pos, dur);
      }
      scrobbler.cancel();
    };
  }, []);

  const handleNextSource = () => {
    if (!session) return;
    const next = fallbackSession(session, currentPosition());
    if (next) switchTo(next);
    else setMessage({ text: 'No other source left' });
  };

  /** Titles whose providers have already been asked again. */
  const searchedAgain = useRef(new Set<string>());
  const recovery = useRef<AbortController | null>(null);
  /** Moves to another source unasked, searching the providers again once the known ones run out. */
  const recover = async () => {
    if (!session) return;
    const move = (from: PlaybackSession) => {
      const next = fallbackSession(from, currentPosition());
      if (!next) return false;
      switchTo(next);
      const q = next.sources[next.activeIndex]?.quality;
      setMessage({ text: `Source failed. Switching stream${q ? ` (${q}p)` : ''}…`, long: true });
      return true;
    };
    if (move(session)) return;
    const ref = session.info.ref;
    if (!ref || searchedAgain.current.has(session.resumeKey)) return;
    searchedAgain.current.add(session.resumeKey);
    const controller = new AbortController();
    recovery.current = controller;
    setRecovering(true);
    setMessage({ text: 'Source failed. Searching other providers…', held: true });
    const found = await findSourcesToPlay(ref, '', controller.signal, preferences.preferredQuality).catch(() => []);
    if (controller.signal.aborted) return;
    setRecovering(false);
    setMessage(null);
    const known = new Set(session.sources.map((source) => source.url));
    move({ ...session, sources: [...session.sources, ...found.filter((source) => !known.has(source.url))] });
  };
  const recoverRef = useRef(recover);
  recoverRef.current = recover;
  useEffect(() => {
    if (failure !== null) void recoverRef.current();
  }, [failure]);
  // Once something else is picked, or the player closes, a search still running no longer matters.
  useEffect(
    () => () => {
      recovery.current?.abort();
      setRecovering(false);
    },
    [session?.resumeKey, session?.activeIndex],
  );

  // Direct play: when opened without preloaded sources, reuse/start the prefetch cache behind OpeningScreen.
  const pendingRef = session && session.sources.length === 0 ? (session.info.ref ?? null) : null;
  const preferredQuality = preferences.preferredQuality;
  const selectedInitialKey = useRef<string | null>(null);
  const initialResumeKey = session?.resumeKey ?? null;
  useEffect(() => {
    const ref = session?.info.ref;
    if (!ref || !initialResumeKey) return;
    const isInitialEmpty = session.sources.length === 0;
    if (!isInitialEmpty && selectedInitialKey.current !== initialResumeKey) return;

    let active = true;
    let startedPlayback = !isInitialEmpty;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    let preferredTimer: ReturnType<typeof setTimeout> | undefined;
    setInitialError(null);

    const applySnapshot = () => {
      if (!active) return;
      const snap = sourceCache.peek(ref);
      if (!snap) return;

      const done = snap.status === 'done' || snap.status === 'error';
      if (!startedPlayback) {
        if (snap.sources.length > 0) {
          const commit = () => {
            if (!active || startedPlayback) return;
            clearTimeout(settleTimer);
            clearTimeout(preferredTimer);
            const current = sourceCache.peek(ref);
            const ranked = rankSourcesForPlay(current?.sources ?? snap.sources, preferredQuality, current?.latencies ?? snap.latencies);
            if (ranked.length === 0) return;
            startedPlayback = true;
            selectedInitialKey.current = initialResumeKey;
            setSession((prev) =>
              prev && prev.resumeKey === initialResumeKey && prev.sources.length === 0
                ? { ...prev, sources: ranked, activeIndex: 0 }
                : prev,
            );
          };
          if (done) {
            commit();
            return;
          }
          const hasNonTorrent = snap.sources.some((s) => s.type !== 'torrent');
          if (hasNonTorrent) {
            if (hasPreferredMatch(snap.sources, preferredQuality)) {
              preferredTimer ??= setTimeout(commit, 1200);
            }
            settleTimer ??= setTimeout(commit, 2500);
          }
        } else if (done) {
          setInitialError(snap.error ?? 'No streams found for this title.');
        }
        return;
      }

      // Append late-arriving sources into the fallback pool without interrupting active playback.
      if (snap.sources.length > 0) {
        setSession((prev) => {
          if (!prev || prev.resumeKey !== initialResumeKey) return prev;
          const known = new Set(prev.sources.map(sourceDedupeKey));
          const extra = rankSourcesForPlay(snap.sources, preferredQuality, snap.latencies).filter(
            (s) => !known.has(sourceDedupeKey(s)),
          );
          if (extra.length === 0) return prev;
          return { ...prev, sources: [...prev.sources, ...extra] };
        });
      }
    };

    const unsubscribe = sourceCache.subscribe(ref, applySnapshot);
    void prefetchSources(ref, initialAttempt > 0 && isInitialEmpty ? { force: true } : undefined).then(applySnapshot);
    applySnapshot();

    return () => {
      active = false;
      clearTimeout(settleTimer);
      clearTimeout(preferredTimer);
      unsubscribe();
    };
    // Only re-run when target episode, retry attempt, or empty-state transitions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(pendingRef), initialResumeKey, initialAttempt, preferredQuality]);

  // A link that never starts gives no error. Torrents report their own progress and failures.
  const waitingToStart = Boolean(activeSource) && !started && failure === null && !torrent.isTorrent;
  useEffect(() => {
    if (!waitingToStart) return;
    const timer = setTimeout(() => setErrorText('This source did not start.'), START_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [waitingToStart, session?.resumeKey, session?.activeIndex]);

  /** Times of recent waits for the network. */
  const stalls = useRef<number[]>([]);
  const dropQuality = () => {
    if (!session) return;
    stalls.current = [];
    const cached = session.info.ref ? sourceCache.peek(session.info.ref) : null;
    const fasterIndex = sameQualityFasterIndex(session, cached?.latencies ?? {});
    if (fasterIndex !== null) {
      const failedIndices = [...new Set([...session.failedIndices, session.activeIndex])];
      const next = { ...selectSource(session, fasterIndex, currentPosition()), failedIndices };
      switchTo(next);
      const q = next.sources[fasterIndex]?.quality;
      setMessage({ text: `Slow server. Switched to faster server${q ? ` (${q}p)` : ''}`, long: true });
      return;
    }
    if (!preferences.autoLowerQualityOnBuffer) return;
    const index = lowerQualityIndex(session);
    if (index === null) return;
    const failedIndices = [...new Set([...session.failedIndices, session.activeIndex])];
    const next = { ...selectSource(session, index, currentPosition()), failedIndices };
    switchTo(next);
    const q = next.sources[index]?.quality;
    setMessage({ text: `Slow network. Switched to ${q ? `${q}p` : 'lower quality'}`, long: true });
  };
  const dropRef = useRef(dropQuality);
  dropRef.current = dropQuality;
  const stalled = started && failure === null && statusEvent.status === 'loading' && !torrent.isTorrent && !panel;
  useEffect(() => {
    if (!stalled || Date.now() - seekedAt.current < SEEK_GRACE_MS) return;
    const counted = addStall(stalls.current, Date.now());
    stalls.current = counted.stalls;
    const timer = setTimeout(() => dropRef.current(), counted.tooMany ? 0 : LONG_STALL_MS);
    return () => clearTimeout(timer);
  }, [stalled]);

  const playEpisode = useCallback(
    async (item: EpisodeItem, sources: StreamSource[], index: number) => {
      if (!session?.info.series) return;
      await persistPosition();
      if (syncStateRef.current.media && syncStateRef.current.duration > 0) {
        void scrobbler.stop(syncStateRef.current.media, syncStateRef.current.position, syncStateRef.current.duration);
      }
      const { store } = await getPluginManager();
      const info = {
        ...session.info,
        ref: item.ref,
        series: atEpisode(session.info.series, item),
        episodeLine: episodeLine(item),
        description: item.description || session.info.description,
      };
      lastDuration.current = 0;
      switchTo(createPlaybackSession(info.title, item.resumeKey, sources, index, getResumePosition(store, item.resumeKey), info));
      wasPlaying.current = false;
      setPanel(null);
      setControls(true);
    },
    [session, persistPosition, switchTo],
  );

  const playNext = useCallback(async () => {
    if (!nextEpisode || !activeSource) return;
    if (nextSearch.current) return;
    const controller = new AbortController();
    nextSearch.current = controller;
    setFindingNext(true);
    const sources = await findSourcesToPlay(nextEpisode.ref, activeSource.provider, controller.signal, preferences.preferredQuality);
    // Cancelled, or something else was picked in the meantime.
    if (nextSearch.current !== controller) return;
    cancelNext();
    if (sources.length === 0) {
      setCountdown(null);
      setMessage({ text: 'No sources found for the next episode' });
      return;
    }
    setMessage(null);
    await playEpisode(nextEpisode, sources, 0);
  }, [nextEpisode, activeSource, preferences.preferredQuality, cancelNext, playEpisode]);

  /** Set once the card has been swiped away, for the episode playing. */
  const [nextDismissed, setNextDismissed] = useState(false);
  /** Seconds until the card acts on its own. */
  const [countdown, setCountdown] = useState<number | null>(null);
  /** Episodes that started on their own, since the viewer last chose one. */
  const autoPlayed = useRef(0);
  const [ended, setEnded] = useState(false);
  useEventListener(player, 'playToEnd', () => {
    setEnded(true);
    if (syncStateRef.current.media) {
      void scrobbler.stop(syncStateRef.current.media, syncStateRef.current.duration, syncStateRef.current.duration, true);
    }
  });
  const resumeKey = session?.resumeKey;
  useEffect(() => {
    setNextDismissed(false);
    setCountdown(null);
    setEnded(false);
  }, [resumeKey]);

  const nextDue =
    started && nextEpisode !== null && !nextDismissed && (ended || nextEpisodeDue(time.currentTime, duration, segments));
  const stillWatching = preferences.stillWatching && preferences.autoPlayNext && autoPlayed.current >= STILL_WATCHING_AFTER;
  useEffect(() => {
    if (!nextDue || !preferences.autoPlayNext) {
      setCountdown(null);
      return;
    }
    if (stillWatching) player.pause();
    setCountdown(stillWatching ? STILL_WATCHING_SECONDS : NEXT_COUNTDOWN);
  }, [nextDue, preferences.autoPlayNext, stillWatching, player]);
  useEffect(() => {
    if (countdown === null || findingNext || panel) return;
    // A paused video waits, except for the question, which pauses it itself.
    if (!stillWatching && !isPlaying && !ended) return;
    const timer = setTimeout(() => {
      if (countdown > 1) return setCountdown(countdown - 1);
      setCountdown(null);
      if (stillWatching) return close();
      autoPlayed.current += 1;
      void playNext();
    }, 1000);
    return () => clearTimeout(timer);
  }, [countdown, findingNext, panel, isPlaying, ended, stillWatching, close, playNext]);

  // Pressing play while being asked answers the question.
  const asking = stillWatching && nextDue;
  const pausedToAsk = useRef(false);
  useEffect(() => {
    if (!asking) pausedToAsk.current = false;
    else if (!isPlaying) pausedToAsk.current = true;
    else if (pausedToAsk.current) {
      autoPlayed.current = 0;
      setCountdown(null);
      setNextDismissed(true);
    }
  }, [asking, isPlaying]);

  const chooseNext = () => {
    autoPlayed.current = 0;
    setCountdown(null);
    void playNext();
  };
  const dismissNext = () => {
    cancelNext();
    setCountdown(null);
    if (stillWatching) close();
    else setNextDismissed(true);
  };

  // The skip button, or the skip itself.
  const [skipDismissed, setSkipDismissed] = useState<string | null>(null);
  const segment = started ? activeSegment(segments, time.currentTime) : null;
  const segmentKey = segment ? `${resumeKey}:${segment.type}` : null;
  const autoSkipped = useRef(new Set<string>());
  useEffect(() => {
    // Once each, so seeking back into it can be watched.
    if (!preferences.autoSkip || !segment || !segmentKey || autoSkipped.current.has(segmentKey)) return;
    autoSkipped.current.add(segmentKey);
    seekTo(segment.end);
    setMessage({ text: skipLabel(segment, duration).replace('Skip', 'Skipped'), icon: SkipForwardIcon });
  }, [preferences.autoSkip, segment, segmentKey, seekTo, duration]);

  const openExternally = () => {
    if (!playable) return;
    player.pause();
    void engine
      .openExternalPlayer(playable.url, session?.info.title ?? '', playable.headers)
      .catch(() => toast('No other video player is installed'));
  };

  const openPanel = (which: NonNullable<typeof panel>) => {
    wasPlaying.current = isPlaying;
    player.pause();
    setPanel(which);
  };

  if (!session) {
    return (
      <View className="flex-1 items-center justify-center bg-black p-6">
        <Text className="text-base text-white">No active playback source.</Text>
        <Pressable onPress={() => router.back()} className="mt-4 rounded-lg bg-white/15 px-5 py-2.5">
          <Text className="text-sm font-semibold text-white">Go back</Text>
        </Pressable>
      </View>
    );
  }

  if (!activeSource) {
    if (pendingRef) {
      if (initialError) {
        return (
          <View className="flex-1 bg-black">
            <StatusBar hidden />
            <ErrorScreen
              message={initialError}
              onBack={close}
              onNext={null}
              onReport={null}
            />
            <View className="absolute inset-x-0 bottom-12 items-center">
              <Pressable
                accessibilityRole="button"
                onPress={() => setInitialAttempt((n) => n + 1)}
                className="rounded-full bg-primary px-6 py-3"
              >
                <Text className="font-t3-bold text-sm text-primary-foreground">Try again</Text>
              </Pressable>
            </View>
          </View>
        );
      }
      return (
        <View className="flex-1 bg-black">
          <StatusBar hidden />
          {preferences.loadingScreen ? (
            <OpeningScreen info={session.info} status="Finding the best stream…" progress={null} onClose={close} />
          ) : (
            <View style={StyleSheet.absoluteFill} className="items-center justify-center gap-3 bg-black">
              <ActivityIndicator size="large" color="#ffffff" />
              <Text className="font-t3-medium text-sm text-white/70">Finding the best stream…</Text>
              <View className="absolute" style={{ right: 24 + insets.right, top: 16 + insets.top }}>
                <IconButton icon={XIcon} label="Close player" onPress={close} />
              </View>
            </View>
          )}
        </View>
      );
    }
    return (
      <View className="flex-1 items-center justify-center bg-black p-6">
        <Text className="text-base text-white">No active playback source.</Text>
        <Pressable onPress={() => router.back()} className="mt-4 rounded-lg bg-white/15 px-5 py-2.5">
          <Text className="text-sm font-semibold text-white">Go back</Text>
        </Pressable>
      </View>
    );
  }

  const externalRows = activeSource.subtitles.map((track, i) => ({ key: `external-${i}`, language: track.language, detail: 'From the source', track }));
  const addonRows = addonSubtitles.map((track, i) => ({ key: `addon-${i}`, language: track.language, detail: `From ${track.addon}`, track }));
  const fileRows = [...externalRows, ...addonRows];
  const embeddedRows = availableSubtitleTracks.map((track, i) => ({ key: `embedded-${i}`, language: track.language, detail: track.label || 'In the video', track }));
  const subtitleRows: SubtitleRow[] = [...externalRows, ...embeddedRows, ...addonRows];
  const selectedSubtitle = subtitleTrack
    ? (fileRows.find((row) => row.track.url === subtitleTrack.url)?.key ?? null)
    : (embeddedRows.find((row) => row.track.id === player.subtitleTrack?.id)?.key ?? null);
  const sourceRows = session.sources
    .map((source, index) => ({
      index,
      label: [source.title || source.provider, source.quality ? `${source.quality}p` : null].filter(Boolean).join(' · '),
      detail: [source.provider, source.type === 'unknown' ? null : source.type.toUpperCase()].filter(Boolean).join(' · '),
      failed: session.failedIndices.includes(index),
      quality: source.quality ?? 0,
    }))
    .sort((a, b) => b.quality - a.quality);

  const applySources = (sourceIndex: number, subtitleKey: string | null) => {
    if (subtitleKey !== selectedSubtitle) {
      const external = fileRows.find((row) => row.key === subtitleKey);
      const embedded = embeddedRows.find((row) => row.key === subtitleKey);
      setSubtitleTrack(external?.track ?? null);
      player.subtitleTrack = embedded?.track ?? null;
      autoSelected.current.subtitle = true;
      setSubtitleDelay(0);
      const chosen = external ?? embedded;
      const language = chosen ? languageName(chosen.language) : SUBTITLES_OFF;
      setPreferred((current) => current && { ...current, subtitle: language });
      void getPluginManager().then((m) => m.store.setSetting(SUBTITLE_KEY, language));
    }
    if (sourceIndex !== session.activeIndex) {
      const position = currentPosition();
      switchTo(selectSource(session, sourceIndex, position));
    }
    closePanel();
  };

  const audioNames = numberRepeats(availableAudioTracks.map((track) => languageName(track.language)));
  // The player names a track only once one has been picked, so until then it is the default.
  const playingAudio = player.audioTrack?.id ?? (availableAudioTracks.find((track) => track.isDefault) ?? availableAudioTracks[0])?.id;
  const audioChoices: Choice[] = availableAudioTracks.map((track, i) => ({
    key: `audio-${i}`,
    label: track.label && languageName(track.label) !== languageName(track.language) ? `${audioNames[i]} · ${track.label}` : audioNames[i],
    selected: playingAudio === track.id,
    onPress: () => {
      player.audioTrack = track;
      autoSelected.current.audio = true;
      const language = languageName(track.language);
      setPreferred((current) => current && { ...current, audio: language });
      void getPluginManager().then((m) => m.store.setSetting(AUDIO_KEY, language));
      closePanel();
    },
  }));

  const chapterNow = chapterAt(chapters, position);
  const chapterChoices: Choice[] = chapters.map((chapter, i) => ({
    key: `chapter-${i}`,
    label: `${formatTime(chapter.start)}  ${chapter.title}`,
    selected: i === chapterNow,
    onPress: () => {
      seekTo(chapter.start);
      closePanel();
    },
  }));

  const syncSubtitles = () => {
    const found = findSubtitleDelay(cues, engine.getEmbeddedCueTimes());
    closePanel();
    if (found === null) return setMessage({ text: 'Not enough subtitles inside the video to compare with yet. Try again in a minute.', long: true });
    setSubtitleDelay(found);
    setMessage({ text: Math.abs(found) < 0.1 ? 'Subtitles are in sync' : `Subtitles moved by ${found > 0 ? '+' : ''}${found.toFixed(2)}s`, long: true });
  };

  const infoSections = (): InfoSection[] => {
    const video = player.videoTrack;
    const bitrate = video?.averageBitrate ?? video?.peakBitrate;
    const audio = availableAudioTracks.find((track) => track.id === playingAudio);
    const embedded = embeddedRows.find((row) => row.key === selectedSubtitle);
    const external = fileRows.find((row) => row.key === selectedSubtitle);
    const subtitle = external ?? embedded;
    return [
      {
        title: 'Source',
        rows: [
          ['Provider', activeSource.provider],
          ['Name', activeSource.title],
          ['Quality', activeSource.quality ? `${activeSource.quality}p` : null],
          ['Type', torrent.isTorrent ? 'Torrent' : activeSource.type === 'unknown' ? null : activeSource.type.toUpperCase()],
          ['Size', activeSource.sizeBytes ? `${(activeSource.sizeBytes / 1024 ** 3).toFixed(2)} GB` : null],
        ],
      },
      {
        title: 'Video',
        rows: [
          ['Player', usesMpv ? 'MPV' : 'ExoPlayer'],
          ['Codec', video?.mimeType?.replace('video/', '').toUpperCase()],
          ['Resolution', video?.size.width ? `${video.size.width} × ${video.size.height}` : null],
          ['Frame rate', video?.frameRate && video.frameRate > 0 ? `${Math.round(video.frameRate * 100) / 100} fps` : null],
          ['Bitrate', bitrate && bitrate > 0 ? `${(bitrate / 1_000_000).toFixed(1)} Mbps` : null],
        ],
      },
      {
        title: 'Audio',
        rows: [
          ['Language', audio ? languageName(audio.language) : null],
          ['Name', audio?.label],
        ],
      },
      {
        title: 'Subtitle',
        rows: [
          ['Language', subtitle ? languageName(subtitle.language) : 'Off'],
          ['From', external ? (external.track.addon ?? 'The source') : embedded ? 'The video' : null],
        ],
      },
    ];
  };

  const overlayOpen = torrent.needsConsent || (failure !== null && !recovering);
  const waitingText = torrent.isTorrent
    ? torrentStatus(torrent.stats, {
        hideStats: torrent.hideStats,
        // Once something has played, a wait is rebuffering.
        bufferedSeconds: started ? time.bufferedPosition - time.currentTime : undefined,
      })
    : 'Buffering…';
  const badges = [
    activeSource.provider,
    activeSource.quality ? `${activeSource.quality}p` : null,
    activeSource.type === 'unknown' ? null : activeSource.type.toUpperCase(),
    session.sources.length > 1 ? `${session.activeIndex + 1}/${session.sources.length}` : null,
  ].filter((badge) => badge !== null);
  const timeText = remaining && duration ? `−${formatTime(duration - position)}` : formatTime(position);
  const actions: ({ icon: Icon; label: string; onPress(): void } | null)[] = [
    { icon: LayersIcon, label: 'Sources', onPress: () => openPanel('sources') },
    { icon: AudioLinesIcon, label: 'Audio', onPress: () => openPanel('audio') },
    session.info.series ? { icon: ListVideoIcon, label: 'Episodes', onPress: () => openPanel('episodes') } : null,
    nextEpisode
      ? { icon: SkipForwardIcon, label: findingNext ? 'Cancel' : 'Next episode', onPress: findingNext ? cancelNext : chooseNext }
      : null,
    { icon: GaugeIcon, label: `${speed}x`, onPress: cycleSpeed },
    { icon: CaptionsIcon, label: 'Subtitle style', onPress: () => openPanel('style') },
    chapters.length > 0 ? { icon: BookmarkIcon, label: 'Chapters', onPress: () => openPanel('chapters') } : null,
    { icon: RatioIcon, label: RESIZE_LABELS[resize], onPress: cycleResize },
    { icon: InfoIcon, label: 'Stream info', onPress: () => openPanel('info') },
    // Only web addresses can be handed to another app.
    playable && /^https?:/.test(playable.url) && !torrent.isTorrent
      ? { icon: ExternalLinkIcon, label: 'External player', onPress: openExternally }
      : null,
  ];
  const shownActions = actions.filter((action) => action !== null);
  const controlsUp = controls && !locked && started;
  /** Keeps the skip button and next episode card above the controls when those are up. */
  const overlayBottom = controlsUp ? 132 : 32;
  const overlaysAllowed = !panel && !locked && (!pauseScreen || asking) && failure === null && !torrent.needsConsent;
  const chapterTitle = chapterNow >= 0 ? chapters[chapterNow]?.title : null;

  return (
    <View className="flex-1 bg-black">
      <StatusBar hidden />
      {mpvPlayer ? (
        <MpvView player={mpvPlayer} style={StyleSheet.absoluteFill} contentFit={resize} />
      ) : (
        <VideoView
          player={exoPlayer}
          style={StyleSheet.absoluteFill}
          nativeControls={false}
          contentFit={resize}
          allowsPictureInPicture
          startsPictureInPictureAutomatically={isPlaying}
          onPictureInPictureStart={() => setPip(true)}
          onPictureInPictureStop={() => setPip(false)}
        />
      )}
      {subtitleTrack ? null : <EmbeddedSubtitleOverlay player={player} raised={controls && !locked && !pip} style={preferences} />}
      {cues.length > 0 && !styledFile ? (
        <SubtitleOverlay player={player} cues={cues} raised={controls && !locked && !pip} style={preferences} delay={subtitleDelay} />
      ) : null}

      {pip ? null : (
        <>
          <PlayerGestures
            locked={locked}
            enabled={preferences.gestures}
            onTap={() => {
              setControls((shown) => !shown);
              touch();
            }}
            onSkip={(zone) => skip(zone === 'back' ? -SKIP_SECONDS : SKIP_SECONDS)}
            onHold={onHold}
            onDragStart={onDragStart}
            onDrag={onDrag}
            onDragEnd={onDragEnd}
          />

          {started && loading && !controls ? (
            <View pointerEvents="none" style={StyleSheet.absoluteFill} className="items-center justify-center gap-3">
              <ActivityIndicator size="large" color="#ffffff" />
              {torrent.isTorrent && !torrent.hideStats ? <Text className="text-sm text-white">{waitingText}</Text> : null}
            </View>
          ) : null}

          {controls && !locked && started ? (
            <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
              <Animated.View
                pointerEvents="none"
                entering={FadeIn.duration(ENTER_MS)}
                exiting={FadeOut.duration(EXIT_MS)}
                className="absolute inset-x-0 top-0"
                style={{ height: 160, experimental_backgroundImage: 'linear-gradient(to bottom, rgba(0,0,0,0.7), rgba(0,0,0,0))' }}
              />
              <Animated.View
                pointerEvents="none"
                entering={FadeIn.duration(ENTER_MS)}
                exiting={FadeOut.duration(EXIT_MS)}
                className="absolute inset-x-0 bottom-0"
                style={{ height: 260, experimental_backgroundImage: 'linear-gradient(to top, rgba(0,0,0,0.85), rgba(0,0,0,0))' }}
              />

              <Animated.View
                entering={slideIn(SlideInUp)}
                exiting={slideOut(SlideOutUp)}
                className="absolute top-2 flex-row"
                style={{ right: 16 + insets.right }}
              >
                <IconButton
                  icon={LockOpenIcon}
                  label="Lock controls"
                  onPress={() => {
                    setLocked(true);
                    setPanel(null);
                  }}
                />
                <IconButton icon={XIcon} label="Close player" onPress={close} />
              </Animated.View>

              <Animated.View
                entering={FadeIn.duration(ENTER_MS)}
                exiting={FadeOut.duration(EXIT_MS)}
                pointerEvents="box-none"
                style={StyleSheet.absoluteFill}
                className="flex-row items-center justify-center gap-14"
              >
                <IconButton icon={RotateCcwIcon} label="Back 10 seconds" onPress={() => skip(-SKIP_SECONDS)}>
                  <SkipGlyph icon={RotateCcwIcon} />
                </IconButton>
                <IconButton
                  icon={isPlaying ? PauseIcon : PlayIcon}
                  label={isPlaying ? 'Pause' : 'Play'}
                  onPress={() => {
                    if (isPlaying) player.pause();
                    else player.play();
                    touch();
                  }}
                >
                  {loading ? (
                    <ActivityIndicator size="large" color="#ffffff" />
                  ) : (
                    isPlaying ? <PauseIcon size={48} color="#ffffff" fill="#ffffff" /> : <PlayIcon size={48} color="#ffffff" fill="#ffffff" />
                  )}
                </IconButton>
                <IconButton icon={RotateCwIcon} label="Forward 10 seconds" onPress={() => skip(SKIP_SECONDS)}>
                  <SkipGlyph icon={RotateCwIcon} />
                </IconButton>
              </Animated.View>

              <Animated.View
                entering={slideIn(SlideInDown)}
                exiting={slideOut(SlideOutDown)}
                pointerEvents="box-none"
                className="absolute inset-x-0 bottom-2 gap-1"
                style={{ paddingLeft: 24 + insets.left, paddingRight: 24 + insets.right }}
              >
                <View pointerEvents="none" className="gap-1">
                  <Text className="font-t3-bold text-xl text-white" numberOfLines={1}>
                    {session.info.title}
                  </Text>
                  {session.info.episodeLine || session.info.year ? (
                    <Text className="font-t3-medium text-sm text-white/80" numberOfLines={1}>
                      {session.info.episodeLine ?? session.info.year}
                    </Text>
                  ) : null}
                  <View className="flex-row flex-wrap gap-1.5">
                    {badges.map((badge) => (
                      <Text key={badge} className="rounded bg-white/15 px-2 py-0.5 font-t3-medium text-[11px] text-white">
                        {badge}
                      </Text>
                    ))}
                  </View>
                  {chapterTitle ? <Text className="font-t3-medium text-xs text-white/70">{chapterTitle}</Text> : null}
                </View>
                <Timeline
                  position={position}
                  buffered={time.bufferedPosition}
                  duration={duration}
                  marks={chapters.map((chapter) => chapter.start)}
                  onScrub={setScrub}
                  onScrubEnd={(seconds) => {
                    setScrub(null);
                    seekTo(seconds);
                    touch();
                  }}
                />
                <View className="flex-row flex-wrap items-center">
                  {(moreActions ? shownActions : shownActions.slice(0, 5)).map((action) => (
                    <ActionButton key={action.label} icon={action.icon} label={action.label} onPress={action.onPress} />
                  ))}
                  {shownActions.length > 5 ? (
                    <IconButton
                      icon={moreActions ? ChevronLeftIcon : ChevronRightIcon}
                      label={moreActions ? 'Fewer actions' : 'More actions'}
                      size={20}
                      onPress={() => {
                        setMoreActions((more) => !more);
                        touch();
                      }}
                    />
                  ) : null}
                  <View className="flex-1" />
                  <Pressable onPress={() => setRemaining((value) => !value)} accessibilityRole="button" className="px-2 py-2">
                    <Text className="font-t3-medium text-xs text-white">{`${timeText} / ${formatTime(duration)}`}</Text>
                  </Pressable>
                </View>
              </Animated.View>
            </View>
          ) : null}

          {controls && locked ? (
            <View pointerEvents="box-none" style={StyleSheet.absoluteFill} className="items-center justify-center">
              <IconButton
                icon={LockIcon}
                label="Unlock"
                size={40}
                onPress={() => {
                  setLocked(false);
                  setControls(true);
                  touch();
                }}
              />
              <Text className="rounded-full bg-black/70 px-4 py-2 font-t3-medium text-sm text-white">Tap to unlock</Text>
              <View className="absolute inset-x-6 bottom-3">
                <Timeline position={position} buffered={time.bufferedPosition} duration={duration} disabled onScrub={() => undefined} onScrubEnd={() => undefined} />
                <Text className="text-right font-t3-medium text-xs text-white">{`${formatTime(position)} / ${formatTime(duration)}`}</Text>
              </View>
            </View>
          ) : null}

          {guide && !panel && !locked ? <ParentalGuide warnings={warnings} onDone={() => setGuide(false)} /> : null}

          {preferences.skipButton && !preferences.autoSkip && overlaysAllowed && segment && (controlsUp || skipDismissed !== segmentKey) ? (
            <SkipButton
              key={segmentKey}
              label={skipLabel(segment, duration)}
              left={24 + insets.left}
              bottom={overlayBottom}
              countdown={!controlsUp}
              onSkip={() => seekTo(segment.end)}
              onDismiss={() => setSkipDismissed(segmentKey)}
            />
          ) : null}

          {nextEpisode && nextDue && overlaysAllowed ? (
            <NextEpisodeCard
              title={`${episodeLine(nextEpisode)}`}
              imageUrl={nextEpisode.imageUrl}
              status={
                findingNext
                  ? 'Finding a source…'
                  : countdown === null
                    ? null
                    : stillWatching
                      ? `Closing in ${countdown}s`
                      : `Playing in ${countdown}s`
              }
              stillWatching={stillWatching}
              right={24 + insets.right}
              bottom={overlayBottom}
              onPlay={chooseNext}
              onDismiss={dismissNext}
            />
          ) : null}

          <LevelBar ref={levelBar} left={insets.left} right={insets.right} />

          {message ? (
            <View pointerEvents="none" style={StyleSheet.absoluteFill} className="items-center pt-6">
              <FeedbackPill icon={message.icon} text={message.text} color={message.color} />
            </View>
          ) : null}

          {pauseScreen && !asking ? (
            <PauseScreen
              info={session.info}
              provider=""
              onPress={() => {
                setPauseScreen(false);
                setControls(true);
                touch();
              }}
            />
          ) : null}

          {!started && !overlayOpen && !preferences.loadingScreen ? (
            <View style={StyleSheet.absoluteFill} className="items-center justify-center bg-black">
              <ActivityIndicator size="large" color="#ffffff" />
              <View className="absolute" style={{ right: 24 + insets.right, top: 16 + insets.top }}>
                <IconButton icon={XIcon} label="Close player" onPress={close} />
              </View>
            </View>
          ) : null}
          {!started && !overlayOpen && preferences.loadingScreen ? (
            <OpeningScreen
              info={session.info}
              status={torrent.isTorrent ? waitingText : playable ? 'Buffering…' : 'Starting stream…'}
              progress={torrent.isTorrent && !torrent.hideStats && torrent.stats?.phase === 'streaming' ? torrent.stats.bufferProgress : null}
              onClose={close}
            />
          ) : null}

          {panel === 'sources' ? (
            <SourcesPanel
              sources={sourceRows}
              activeIndex={session.activeIndex}
              subtitles={subtitleRows}
              subtitleKey={selectedSubtitle}
              onApply={applySources}
              onClose={closePanel}
            />
          ) : null}
          {panel === 'episodes' && session.info.series ? (
            <EpisodesPanel series={session.info.series} onPlay={(item, sources, index) => {
              autoPlayed.current = 0;
              void playEpisode(item, sources, index);
            }} onClose={closePanel} />
          ) : null}
          {panel === 'chapters' ? (
            <SidePanel title="Chapters" choices={chapterChoices} empty="No chapters." onClose={closePanel} />
          ) : null}
          {panel === 'style' ? (
            <SubtitleStylePanel
              preferences={preferences}
              onChange={updatePreferences}
              delay={subtitleDelay}
              onDelay={setSubtitleDelay}
              // Only ExoPlayer tells when the lines inside the video start.
              onSync={cues.length > 0 && !usesMpv && availableSubtitleTracks.length > 0 ? syncSubtitles : null}
              styled={styledFile}
              onClose={closePanel}
            />
          ) : null}
          {panel === 'info' ? <StreamInfoPanel sections={infoSections()} onClose={closePanel} /> : null}
          {panel === 'audio' ? (
            <AudioPanel
              choices={audioChoices}
              preferences={preferences}
              onChange={updatePreferences}
              delay={audioDelay}
              onDelay={(milliseconds) => updatePreferences({ audioDelays: { ...preferences.audioDelays, [audioOutput]: milliseconds } })}
              onClose={closePanel}
            />
          ) : null}

          {failure !== null && !recovering ? (
            <ErrorScreen
              message={failure}
              onBack={close}
              onNext={fallbackSession(session, 0) ? handleNextSource : null}
              onReport={() => {
                const report = recordErrorReport({
                  category: 'playback_error',
                  error: failure,
                  context: {
                    screen: 'player',
                    operation: 'playback_error_screen',
                    pluginId: playing?.pluginId,
                    pluginName: playing?.provider,
                    mediaTitle,
                  },
                });
                void sendReportToAiAgent(report).then((res) => {
                  if (res.ok && res.method === 'webhook') toast('Sent to AI agent');
                  else if (!res.ok && res.error !== 'Share dismissed') toast(res.error);
                });
              }}
            />
          ) : null}

          {torrent.needsConsent ? (
            <View style={StyleSheet.absoluteFill} className="items-center justify-center gap-3 bg-black px-16">
              <Text className="font-t3-bold text-lg text-white">P2P Streaming</Text>
              <Text className="max-w-xl font-t3-regular text-xs leading-4 text-white/80">{P2P_CONSENT}</Text>
              <View className="flex-row gap-3">
                <Pressable accessibilityRole="button" onPress={close} className="rounded-full bg-white/15 px-5 py-2.5">
                  <Text className="font-t3-medium text-sm text-white">Cancel</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => void torrent.enable()} className="rounded-full bg-primary px-5 py-2.5">
                  <Text className="font-t3-medium text-sm text-primary-foreground">Enable P2P</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const episodeOf = (series: NonNullable<PlaybackSession['info']['series']>) => {
  if (series.kind === 'tmdb') return { season: series.season, episode: series.episode };
  if (series.kind === 'addon') {
    const at = series.videos.findIndex((video) => video.id === series.videoId);
    return { season: series.videos[at]?.season ?? 1, episode: series.videos[at]?.episode ?? at + 1 };
  }
  const index = series.episodes.findIndex((ep) => ep.data === series.data);
  return { season: series.episodes[index]?.season ?? 1, episode: series.episodes[index]?.episode ?? index + 1 };
};

/** Subtitles for the title from the viewer's add-ons. */
function useAddonSubtitles(session: PlaybackSession | null) {
  const [found, setFound] = useState<{ key: string; tracks: SubtitleTrack[] } | null>(null);
  const key = session?.resumeKey ?? '';
  const imdbId = session?.info.imdbId;
  const series = session?.info.series;
  const episode = series ? episodeOf(series) : null;
  const hasEpisode = episode !== null;
  const season = episode?.season ?? 0;
  const episodeNumber = episode?.episode ?? 0;
  useEffect(() => {
    const controller = new AbortController();
    void getPluginManager()
      .then(({ store }) =>
        imdbId
          ? loadAddonSubtitles(getSubtitleAddons(store), imdbId, hasEpisode ? { season, episode: episodeNumber } : null, controller.signal)
          : [],
      )
      .then((tracks) => {
        if (!controller.signal.aborted) setFound({ key, tracks });
      });
    return () => controller.abort();
  }, [key, imdbId, hasEpisode, season, episodeNumber]);
  const done = found?.key === key;
  return { addonSubtitles: done ? found.tracks : NO_TRACKS, addonsDone: done };
}
const NO_TRACKS: SubtitleTrack[] = [];

/** Opening and ending times, when the title is an anime. */
function useAnimeSegments(session: PlaybackSession | null, enabled: boolean, clientId: string) {
  const [found, setFound] = useState<Segment[]>([]);
  const key = session?.resumeKey;
  const titlesKey = JSON.stringify(session?.info.animeTitles ?? []);
  const series = session?.info.series;
  const episode = series ? episodeOf(series) : null;
  const season = episode?.season ?? null;
  const episodeNumber = episode?.episode ?? 1;
  useEffect(() => {
    setFound([]);
    const animeTitles = JSON.parse(titlesKey) as string[];
    if (!enabled || !animeTitles.length) return;
    const at = { season, episode: episodeNumber };
    // Anime sites give each season its own page, named after it.
    const named = splitSeason(animeTitles[0]!);
    const anime = at.season === 1 && named.season > 1 ? { titles: [named.name], season: named.season, episode: at.episode } : { titles: animeTitles, ...at };
    const controller = new AbortController();
    void loadAnimeSegments(anime, clientId, controller.signal).then((segments) => {
      if (!controller.signal.aborted) setFound(segments);
    });
    return () => controller.abort();
  }, [key, enabled, clientId, titlesKey, season, episodeNumber]);
  return found;
}

/** A circular arrow with the number of seconds it skips. */
function SkipGlyph({ icon: Arrow }: { icon: Icon }) {
  return (
    <View className="items-center justify-center">
      <Arrow size={40} color="#ffffff" strokeWidth={1.75} />
      <Text className="absolute font-t3-bold text-[11px] text-white">{SKIP_SECONDS}</Text>
    </View>
  );
}
