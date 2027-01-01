import { requireNativeModule, requireNativeView, SharedObject } from 'expo';
import type { AudioTrack, SubtitleTrack, VideoPlayerStatus, VideoTrack } from 'expo-video';
import type { ComponentType } from 'react';
import type { ViewProps } from 'react-native';

export type CloudstreamProbe = {
  provider: string;
  results: number;
  links: number;
  status: number;
  contentType: string | null;
  okhttp: string;
};

export type SafeModeState = {
  active: boolean;
  crashTimestamps: number[];
  triggeredAt: number | null;
};

export type TorrentOptions = {
  profile: 'soft' | 'balanced' | 'fast';
  cache: 'memory' | 'none' | '2gb' | '5gb' | '10gb';
  /** Bytes per second; 0 turns uploading off and -1 removes the limit. */
  uploadLimit: number;
};

export type TorrentStats = {
  phase: 'idle' | 'starting_engine' | 'fetching_metadata' | 'preparing_stream' | 'streaming';
  error: string | null;
  peers: number;
  seeds: number;
  downloadSpeed: number;
  uploadSpeed: number;
  downloadedBytes: number;
  bufferProgress: number;
};

export type DownloadAction = { id: string; action: 'pause' | 'resume' | 'cancel' };

/** Settings of whichever player is playing. What is left out goes back to its default. */
export type PlayerOptions = {
  gainDb?: number;
  nightMode?: string;
  audioDelayMs?: number;
  subtitleDelayMs?: number;
  /** Speakers to mix surround sound down to, 0 for none. Applies to the next video. */
  channels?: number;
  /** Draw ASS/SSA subtitles with libass. Applies to the next player. */
  styledSubtitles?: boolean;
  styledSubtitleScale?: number;
  /** Hide the text of subtitles inside the video, because the `cuesChange` listener draws it. */
  drawsCues?: boolean;
  /** Seconds MPV reads ahead. */
  bufferSeconds?: number;
};

type MpvPlayerEvents = {
  statusChange(event: { status: VideoPlayerStatus; error?: { message: string } | null }): void;
  playingChange(event: { isPlaying: boolean }): void;
  timeUpdate(event: { currentTime: number; bufferedPosition: number }): void;
  sourceLoad(event: { duration: number }): void;
  playToEnd(): void;
  availableAudioTracksChange(event: { availableAudioTracks: AudioTrack[] }): void;
  availableSubtitleTracksChange(event: { availableSubtitleTracks: SubtitleTrack[] }): void;
  cuesChange(event: { text: string }): void;
};

/** What the engine adds to the events of expo-video's player. */
export type ExoPlayerEvents = {
  cuesChange(event: { text: string }): void;
  /** The phone cannot decode the picture, so only the sound plays. */
  videoUnsupported(): void;
};

/** MPV, with the parts of expo-video's `VideoPlayer` that the player screen uses. */
export declare class MpvPlayer extends SharedObject<MpvPlayerEvents> {
  readonly status: VideoPlayerStatus;
  readonly playing: boolean;
  readonly duration: number;
  readonly bufferedPosition: number;
  readonly videoTrack: VideoTrack | null;
  readonly availableAudioTracks: AudioTrack[];
  readonly availableSubtitleTracks: SubtitleTrack[];
  currentTime: number;
  playbackRate: number;
  audioTrack: AudioTrack | null;
  subtitleTrack: SubtitleTrack | null;
  /** Opens a video, from `start` seconds in. */
  load(source: { url: string; headers: Record<string, string>; start: number } | null): void;
  play(): void;
  pause(): void;
  seekBy(seconds: number): void;
  setStyledSubtitle(text: string | null): void;
}

type NuvstreamEngine = {
  MpvPlayer: typeof MpvPlayer;
  setPlayerOptions(options: PlayerOptions): void;
  /** Remembers the keys, as `kid:key,kid:key` in hex, that open the video at this address. */
  setClearKeys(url: string, keys: string | null): void;
  /** Why ExoPlayer last failed, as one of its error codes, or 0. */
  getPlayerErrorCode(): number;
  /** When the lines of each text track inside the video start, in seconds, as far as it has been read. */
  getEmbeddedCueTimes(): number[][];
  /** Has libass draw a subtitle file over ExoPlayer. False when it cannot. */
  setStyledSubtitle(text: string | null): boolean;
  /** Names the device that sound plays on. */
  getAudioOutput(): string | null;
  getNuvioStreams(
    code: string,
    tmdbId: string,
    mediaType: string,
    season: number | null,
    episode: number | null,
    settingsJson: string,
    host: { scraperId: string; tmdbApiKey: string }
  ): Promise<string>;
  testLoadNuvio(code: string): Promise<boolean>;
  /** Makes one new file in the phone's Downloads folder from the tracks, and returns where it is. */
  saveToDownloads(
    tracks: { path: string; offset?: number; length?: number; key?: string; iv?: string }[][],
    fileName: string,
    mimeType: string
  ): Promise<string>;
  getNuvioSettings(code: string): Promise<string>;
  /** Loads the file afresh, lists its providers as JSON and unloads it again. */
  testLoadCloudstream(pathOrUri: string): Promise<string>;
  /** The providers as JSON: name, lang, types and hasMainPage. The extension stays loaded. */
  cloudstreamProviders(pathOrUri: string): Promise<string>;
  unloadCloudstream(pathOrUri: string): Promise<void>;
  /** These four run the named provider of the extension, or its first when `provider` is null. */
  cloudstreamHome(pathOrUri: string, page: number, provider: string | null): Promise<string>;
  cloudstreamSearch(pathOrUri: string, query: string, page: number, provider: string | null): Promise<string>;
  cloudstreamLoad(pathOrUri: string, url: string, provider: string | null): Promise<string>;
  cloudstreamLoadLinks(pathOrUri: string, data: string, provider: string | null): Promise<string>;
  /** Resolves with the local address that serves the torrent's video. */
  torrentStart(
    magnet: string,
    fileIndex: number | null,
    fileName: string | null,
    options: TorrentOptions
  ): Promise<string>;
  torrentStats(): Promise<TorrentStats>;
  torrentShutdown(): Promise<void>;
  /** Resolves with the bytes still cached. */
  torrentClearCache(options: TorrentOptions): Promise<number>;
  /** The phone's media volume, from 0 to 1. */
  getMediaVolume(): number;
  /** How many steps the phone's media volume has. */
  getMediaVolumeSteps(): number;
  setMediaVolume(level: number): void;
  /** Fails when no installed app can play the address. */
  openExternalPlayer(url: string, title: string, headers: Record<string, string>): Promise<void>;
  startDownloadService(title: string): Promise<void>;
  stopDownloadService(): Promise<void>;
  /** One notification per download; progress is a percentage, or -1 when unknown. */
  showDownloadNotification(id: string, title: string, text: string, progress: number, state: string): void;
  dismissDownloadNotification(id: string): void;
  dismissDownloadNotifications(): void;
  addListener(event: 'onDownloadAction', listener: (e: DownloadAction) => void): { remove(): void };
  addListener(event: 'onAudioOutputChange', listener: (e: { output: string | null }) => void): { remove(): void };
  /** The phone's processor types, best first. */
  getSupportedAbis(): string[];
  /** Opens Android's installer for a downloaded APK. */
  installApk(pathOrUri: string): Promise<void>;
  setFileReadOnly(pathOrUri: string): Promise<boolean>;
  getSafeModeState(): Promise<SafeModeState>;
  exitSafeMode(): Promise<SafeModeState>;
  probeCloudstream(url: string, sha256: string, query: string): Promise<CloudstreamProbe>;
};

/** The picture of an `MpvPlayer`. */
export const MpvView: ComponentType<ViewProps & { player: MpvPlayer; contentFit: 'contain' | 'cover' | 'fill' }> =
  requireNativeView('NuvstreamEngine');

export default requireNativeModule<NuvstreamEngine>('NuvstreamEngine');
