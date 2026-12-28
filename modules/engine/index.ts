import { requireNativeModule } from 'expo';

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

type NuvstreamEngine = {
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
  testLoadCloudstream(pathOrUri: string): Promise<string[]>;
  cloudstreamHome(pathOrUri: string, page: number): Promise<string>;
  cloudstreamSearch(pathOrUri: string, query: string, page: number): Promise<string>;
  cloudstreamLoad(pathOrUri: string, url: string): Promise<string>;
  cloudstreamLoadLinks(pathOrUri: string, data: string): Promise<string>;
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
  /** The phone's processor types, best first. */
  getSupportedAbis(): string[];
  /** Opens Android's installer for a downloaded APK. */
  installApk(pathOrUri: string): Promise<void>;
  setFileReadOnly(pathOrUri: string): Promise<boolean>;
  getSafeModeState(): Promise<SafeModeState>;
  exitSafeMode(): Promise<SafeModeState>;
  probeCloudstream(url: string, sha256: string, query: string): Promise<CloudstreamProbe>;
};

export default requireNativeModule<NuvstreamEngine>('NuvstreamEngine');
