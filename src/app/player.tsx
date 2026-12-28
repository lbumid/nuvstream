import engine from '@engine';
import { useEvent, useEventListener } from 'expo';
import * as Brightness from 'expo-brightness';
import { NavigationBar } from 'expo-navigation-bar';
import { router } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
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
} from '@/components/icons';
import { ActionButton, type Choice, IconButton, SidePanel } from '@/components/player/parts';
import { EpisodesPanel } from '@/components/player/EpisodesPanel';
import { LevelBar, type LevelBarHandle } from '@/components/player/LevelBar';
import { FeedbackPill, NextEpisodeCard, ParentalGuide, SkipButton } from '@/components/player/Overlays';
import { PlayerGestures } from '@/components/player/PlayerGestures';
import { SubtitleStylePanel } from '@/components/player/SubtitleStylePanel';
import { SourcesPanel, type SubtitleRow } from '@/components/player/SourcesPanel';
import { ErrorScreen, OpeningScreen, PauseScreen } from '@/components/player/Screens';
import { type InfoSection, StreamInfoPanel } from '@/components/player/StreamInfoPanel';
import { Timeline } from '@/components/player/Timeline';
import { toast } from '@/components/toast';
import { recordErrorReport, sendReportToAiAgent } from '@/features/errorReports/platform';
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
} from '@/features/player/gestures';
import { type Chapter, chapterAt } from '@/features/player/chapters';
import { findNextEpisode, findSourcesToPlay } from '@/features/player/episodes';
import { loadChapters } from '@/features/player/loadChapters';
import { fetchParentalWarnings, type ParentalWarning } from '@/features/player/parentalGuide';
import { atEpisode, type EpisodeItem, episodeLine } from '@/features/player/series';
import { loadSegments } from '@/features/player/loadSegments';
import { loadSubtitleText } from '@/features/player/loadSubtitle';
import { activeSegment, chapterSegments, mergeSegments, nextEpisodeDue, type Segment, skipLabel } from '@/features/player/skip';
import { usePreferences } from '@/features/player/usePreferences';
import {
  createPlaybackSession,
  selectSource,
  buildExpoVideoSource,
  formatTime,
  type PlaybackSession,
} from '@/features/player/playbackSession';
import { LONG_STALL_MS, START_TIMEOUT_MS, addStall, fallbackSession, lowerQualityIndex } from '@/features/player/recovery';
import { getResumePosition, saveResumePosition } from '@/features/player/resumeStore';
import { takePendingPlaybackSession } from '@/features/player/sessionBridge';
import { findLanguage, languageName, numberRepeats } from '@/features/player/languages';
import { SubtitleOverlay } from '@/features/player/SubtitleOverlay';
import { type Cue, parseSubtitles } from '@/features/player/subtitles';
import { getPluginManager } from '@/features/plugins/platform';
import { extractMediaIds, isResumableProgress } from '@/features/sync/mediaIds';
import { readSyncedProgress, scrobbler } from '@/features/sync/service';
import type { SubtitleTrack } from '@/features/sources/types';
import { P2P_CONSENT } from '@/features/torrent/settings';
import { torrentStatus } from '@/features/torrent/status';
import type { StreamSource } from '@/features/sources/types';
import { useTorrent } from '@/features/torrent/useTorrent';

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

export default function PlayerScreen() {
  const insets = useSafeAreaInsets();
  const [session, setSession] = useState<PlaybackSession | null>(() => takePendingPlaybackSession());
  const [errorText, setErrorText] = useState<string | null>(null);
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
  const [preferences, updatePreferences] = usePreferences();
  const [subtitleDelay, setSubtitleDelay] = useState(0);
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

  const videoSource = playable
    ? {
        ...buildExpoVideoSource(playable),
        metadata: { title: session!.info.title, artist: session!.info.episodeLine ?? undefined, artwork: session!.info.posterUrl ?? undefined },
        // Two providers can return the same link. This still makes switching between them reload.
        slot: `${session!.resumeKey}:${session!.activeIndex}`,
      }
    : null;
  /** Where the next source to load should start. */
  const resumeAt = useRef(session?.positionSeconds ?? 0);

  const player = useVideoPlayer(
    videoSource,
    (p) => {
      p.timeUpdateEventInterval = 0.25;
      p.showNowPlayingNotification = true;
      p.playbackRate = speed;
      if (session && session.positionSeconds > 0) p.currentTime = session.positionSeconds;
      p.play();
    },
  );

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

  useEffect(() => {
    if (statusEvent.status === 'error') {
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
  }, [mediaTitle, playing?.pluginId, playing?.provider, statusEvent]);

  // Landscape without system bars, and the brightness goes back to the phone's own afterwards.
  useEffect(() => {
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => undefined);
    NavigationBar.setHidden(true);
    // Read ahead, so the first brightness swipe can start at once.
    void Brightness.getBrightnessAsync()
      .then((level) => (levels.current.brightness ??= level))
      .catch(() => undefined);
    void getPluginManager().then((m) => {
      const saved = m.store.getSetting(RESIZE_KEY) as ResizeMode | null;
      if (saved && RESIZE_MODES.includes(saved)) setResize(saved);
      setPreferred({ subtitle: m.store.getSetting(SUBTITLE_KEY), audio: m.store.getSetting(AUDIO_KEY) });
    });
    return () => {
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

  // Back closes a panel first, and does nothing while locked.
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (panel) closePanel();
      else if (locked) setControls(true);
      else return false;
      return true;
    });
    return () => listener.remove();
  }, [panel, locked]);

  useEffect(() => {
    setCues([]);
    if (!subtitleTrack) return;
    let active = true;
    loadSubtitleText(subtitleTrack)
      .then((text) => {
        if (!active) return;
        const parsed = parseSubtitles(text);
        if (parsed.length === 0) throw new Error('unsupported format');
        setCues(parsed);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setSubtitleTrack(null);
        setMessage({ text: `Could not load subtitles: ${err instanceof Error ? err.message : String(err)}` });
      });
    return () => {
      active = false;
    };
  }, [subtitleTrack]);

  const { availableSubtitleTracks } = useEvent(player, 'availableSubtitleTracksChange', {
    availableSubtitleTracks: player.availableSubtitleTracks,
  });
  const { availableAudioTracks } = useEvent(player, 'availableAudioTracksChange', {
    availableAudioTracks: player.availableAudioTracks,
  });
  useEffect(() => {
    if (!preferred || !started) return;
    if (!autoSelected.current.subtitle && preferred.subtitle) {
      const off = preferred.subtitle === SUBTITLES_OFF;
      const external = off ? null : findLanguage(activeSource?.subtitles ?? [], preferred.subtitle);
      const embedded = off || external ? null : findLanguage(availableSubtitleTracks, preferred.subtitle);
      setSubtitleTrack(external);
      player.subtitleTrack = embedded;
      autoSelected.current.subtitle = off || external !== null || embedded !== null;
    }
    if (!autoSelected.current.audio && preferred.audio && availableAudioTracks.length > 0) {
      const track = findLanguage(availableAudioTracks, preferred.audio);
      if (track) player.audioTrack = track;
      autoSelected.current.audio = true;
    }
  }, [preferred, started, availableSubtitleTracks, availableAudioTracks, activeSource, player]);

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
  const episodeNumbers = series?.kind === 'tmdb' ? `${series.season}:${series.episode}` : null;
  const [introDb, setIntroDb] = useState<Segment[]>([]);
  useEffect(() => {
    setIntroDb([]);
    // Without its season and episode, a show's times cannot be told apart.
    if (!imdbId || (series && !episodeNumbers)) return;
    const [season, episode] = episodeNumbers?.split(':').map(Number) ?? [];
    const controller = new AbortController();
    void loadSegments(imdbId, episodeNumbers ? { season: season!, episode: episode! } : null, controller.signal).then((found) => {
      if (!controller.signal.aborted) setIntroDb(found);
    });
    return () => controller.abort();
  }, [imdbId, episodeNumbers]);
  const segments = mergeSegments(introDb, chapterSegments(chapters, duration));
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
      if (player.currentTime > 0) saveResumePosition(manager.store, session.resumeKey, player.currentTime);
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

  const close = () => {
    void persistPosition();
    if (syncStateRef.current.media) {
      void scrobbler.stop(syncStateRef.current.media, syncStateRef.current.position, syncStateRef.current.duration);
    }
    router.back();
  };

  const syncStateRef = useRef<{ media: ReturnType<typeof extractMediaIds>; position: number; duration: number }>({
    media: null,
    position: 0,
    duration: 0,
  });

  const touch = () => setActivity((n) => n + 1);
  const seekedAt = useRef(0);
  const seekTo = (seconds: number) => {
    seekedAt.current = Date.now();
    player.currentTime = Math.min(duration || seconds, Math.max(0, seconds));
  };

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
      return;
    }
    setMessage((shown) => shown && { ...shown, held: false });
    if (drag.current.seconds !== 0) seekTo(drag.current.position + drag.current.seconds);
  };

  const onHold = (active: boolean) => {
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

  const switchTo = (next: NonNullable<typeof session>) => {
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
  };
  // A player that has failed may report 0, so the last position seen is kept.
  const lastPosition = useRef(session?.positionSeconds ?? 0);
  if (started && !failure && time.currentTime > 0) lastPosition.current = time.currentTime;
  const currentPosition = () => (player.currentTime > 0 ? player.currentTime : lastPosition.current);

  // Trakt/Simkl scrobbling (event-driven only: start, pause, stop, end) and remote resume.
  const syncMedia = extractMediaIds(session?.info);
  const lastDuration = useRef(0);
  if (duration > 0) lastDuration.current = duration;
  syncStateRef.current = {
    media: syncMedia,
    position: currentPosition(),
    duration: duration > 0 ? duration : lastDuration.current,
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
  const describe = (source: StreamSource) =>
    [source.provider, source.quality ? `${source.quality}p` : null].filter(Boolean).join(' · ');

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
      setMessage({ text: `Source failed. Trying ${describe(next.sources[next.activeIndex]!)}`, long: true });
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
    const found = await findSourcesToPlay(ref, '', controller.signal).catch(() => []);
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

  // A link that never starts gives no error. Torrents report their own progress and failures.
  const waitingToStart = !started && failure === null && !torrent.isTorrent;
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
    const index = lowerQualityIndex(session);
    if (index === null) return;
    const next = selectSource(session, index, currentPosition());
    switchTo(next);
    setMessage({ text: `Slow network. Switched to ${describe(next.sources[index]!)}`, long: true });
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

  const playEpisode = async (item: EpisodeItem, sources: StreamSource[], index: number) => {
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
    switchTo(createPlaybackSession(info.title, item.resumeKey, sources, index, getResumePosition(store, item.resumeKey), info));
    wasPlaying.current = false;
    setPanel(null);
    setControls(true);
  };

  const playNext = async () => {
    if (!nextEpisode || !activeSource) return;
    if (nextSearch.current) return;
    const controller = new AbortController();
    nextSearch.current = controller;
    setFindingNext(true);
    const sources = await findSourcesToPlay(nextEpisode.ref, activeSource.provider, controller.signal);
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
  };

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
  }, [countdown, findingNext, panel, isPlaying, ended, stillWatching]);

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
  }, [preferences.autoSkip, segmentKey]);

  const openExternally = () => {
    if (!playable) return;
    player.pause();
    void engine
      .openExternalPlayer(playable.url, session?.info.title ?? '', playable.headers)
      .catch(() => toast('No other video player is installed'));
  };

  const wasPlaying = useRef(false);
  const openPanel = (which: NonNullable<typeof panel>) => {
    wasPlaying.current = isPlaying;
    player.pause();
    setPanel(which);
  };
  const closePanel = () => {
    setPanel(null);
    if (wasPlaying.current) player.play();
    wasPlaying.current = false;
    touch();
  };

  if (!session || !activeSource) {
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
  const embeddedRows = availableSubtitleTracks.map((track, i) => ({ key: `embedded-${i}`, language: track.language, detail: track.label || 'In the video', track }));
  const subtitleRows: SubtitleRow[] = [...externalRows, ...embeddedRows];
  const selectedSubtitle = subtitleTrack
    ? (externalRows.find((row) => row.track.url === subtitleTrack.url)?.key ?? null)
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
      const external = externalRows.find((row) => row.key === subtitleKey);
      const embedded = embeddedRows.find((row) => row.key === subtitleKey);
      setSubtitleTrack(external?.track ?? null);
      player.subtitleTrack = embedded?.track ?? null;
      autoSelected.current.subtitle = true;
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

  const infoSections = (): InfoSection[] => {
    const video = player.videoTrack;
    const bitrate = video?.averageBitrate ?? video?.peakBitrate;
    const audio = availableAudioTracks.find((track) => track.id === playingAudio);
    const embedded = embeddedRows.find((row) => row.key === selectedSubtitle);
    const external = externalRows.find((row) => row.key === selectedSubtitle);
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
          ['From', external ? 'The source' : embedded ? 'The video' : null],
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
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        nativeControls={false}
        contentFit={resize}
        allowsPictureInPicture
        startsPictureInPictureAutomatically={isPlaying}
        onPictureInPictureStart={() => setPip(true)}
        onPictureInPictureStop={() => setPip(false)}
      />
      {cues.length > 0 ? (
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
              <View
                pointerEvents="none"
                className="absolute inset-x-0 top-0"
                style={{ height: 160, experimental_backgroundImage: 'linear-gradient(to bottom, rgba(0,0,0,0.7), rgba(0,0,0,0))' }}
              />
              <View
                pointerEvents="none"
                className="absolute inset-x-0 bottom-0"
                style={{ height: 260, experimental_backgroundImage: 'linear-gradient(to top, rgba(0,0,0,0.85), rgba(0,0,0,0))' }}
              />

              <View className="absolute top-2 flex-row" style={{ right: 16 + insets.right }}>
                <IconButton
                  icon={LockOpenIcon}
                  label="Lock controls"
                  onPress={() => {
                    setLocked(true);
                    setPanel(null);
                  }}
                />
                <IconButton icon={XIcon} label="Close player" onPress={close} />
              </View>

              <View pointerEvents="box-none" style={StyleSheet.absoluteFill} className="flex-row items-center justify-center gap-14">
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
              </View>

              <View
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
              </View>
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
              provider={activeSource.provider}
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
              <View className="absolute right-6 top-4">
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
              onClose={closePanel}
            />
          ) : null}
          {panel === 'info' ? <StreamInfoPanel sections={infoSections()} onClose={closePanel} /> : null}
          {panel === 'audio' ? (
            <SidePanel title="Audio" choices={audioChoices} empty="This video has one audio track." onClose={closePanel} />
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
                <Pressable accessibilityRole="button" onPress={() => void torrent.enable()} className="rounded-full bg-white px-5 py-2.5">
                  <Text className="font-t3-medium text-sm text-black">Enable P2P</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </>
      )}
    </View>
  );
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
