export type SyncService = 'trakt' | 'simkl';

export type HttpResponse = {
  status: number;
  bodyText: string;
};

export type HttpRequest = {
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: string;
};

/** Minimal HTTP transport injected into API clients for testing and reuse. */
export type HttpTransport = (request: HttpRequest) => Promise<HttpResponse>;

export type ServiceCredentials = {
  clientId: string;
  /** Optional: legacy Trakt apps and confidential Simkl server apps. */
  clientSecret: string | null;
  /** True when the client ID comes from build-time env rather than user input. */
  fromEnv: boolean;
};

export type ServiceAuth = {
  accessToken: string;
  refreshToken: string | null;
  /** Unix timestamp in milliseconds when the access token expires, or null if unknown. */
  expiresAt: number | null;
  scope: string | null;
  username: string | null;
};

export type ServiceSettings = {
  enabled: boolean;
  clientId: string;
  clientSecret: string;
  auth: ServiceAuth | null;
};

export type DeviceCodeChallenge = {
  service: SyncService;
  deviceCode: string;
  userCode: string;
  verificationUrl: string;
  expiresAt: number;
  /** Polling interval in seconds. */
  intervalSeconds: number;
};

export type DevicePollResult =
  | { status: 'pending' }
  | { status: 'slow_down'; intervalSeconds: number }
  | { status: 'approved'; auth: ServiceAuth }
  | { status: 'expired' }
  | { status: 'denied' }
  | { status: 'error'; message: string };

export type MediaIds =
  | {
      kind: 'movie';
      title: string;
      year: number | null;
      imdbId: string | null;
      tmdbId: number | null;
    }
  | {
      kind: 'episode';
      title: string;
      year: number | null;
      imdbId: string | null;
      tmdbId: number | null;
      season: number;
      episode: number;
    };

export type ScrobbleAction = 'start' | 'pause' | 'stop';

export type RemotePlaybackItem = {
  service: SyncService;
  id: number;
  kind: 'movie' | 'episode';
  /** Percentage from 0 to 100. */
  progress: number;
  /** ISO timestamp string from the service, if provided. */
  pausedAt: string | null;
  tmdbId: number | null;
  imdbId: string | null;
  season: number | null;
  episode: number | null;
  title: string | null;
};

export type SyncedProgress = {
  service: SyncService;
  /** Percentage from 0 to 100. */
  progress: number;
  pausedAt: string | null;
  updatedAt: number;
};

export type SyncState = {
  trakt: ServiceSettings;
  simkl: ServiceSettings;
  lastSyncedAt: number | null;
  lastSyncCount: number;
  lastError: string | null;
};
