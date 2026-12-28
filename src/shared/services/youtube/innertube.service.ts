const WATCH_URL = 'https://www.youtube.com/watch?v=';
const INNERTUBE_BASE = 'https://www.youtube.com/youtubei/v1/player';
const FALLBACK_API_KEY = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8';

export interface InnertubeClient {
  name: 'ANDROID' | 'IOS';
  version: string;
  userAgent: string;
  /** Enum value sent as x-youtube-client-name (ANDROID=3, IOS=5). */
  clientNameId: number;
}

export const ANDROID_CLIENT: InnertubeClient = {
  name: 'ANDROID',
  version: '20.10.35',
  userAgent: 'com.google.android.youtube/20.10.35 (Linux; U; Android 14; en_US) gzip',
  clientNameId: 3,
};

export const IOS_CLIENT: InnertubeClient = {
  name: 'IOS',
  version: '20.10.1',
  userAgent: 'com.google.ios.youtube/20.10.1 (iPhone16,2; U; CPU iOS 17_4 like Mac OS X)',
  clientNameId: 5,
};

export interface InnertubeCredentials {
  apiKey: string;
  visitorData?: string;
}

export interface InnertubeResponse {
  streamingData?: {
    formats?: RawFormat[];
    adaptiveFormats?: RawFormat[];
    hlsManifestUrl?: string;
  };
  playabilityStatus?: { status?: string; reason?: string };
}

export interface RawFormat {
  url?: string;
  mimeType?: string;
  bitrate?: number;
  width?: number;
  height?: number;
  fps?: number;
  audioChannels?: number;
  audioSampleRate?: string;
  qualityLabel?: string;
  itag?: number;
  initRange?: { start: string; end: string };
  indexRange?: { start: string; end: string };
  approxDurationMs?: string;
  audioTrack?: { audioIsDefault?: boolean };
  isDrc?: boolean;
}

export async function fetchCredentials(
  videoId: string,
  signal?: AbortSignal,
): Promise<InnertubeCredentials> {
  try {
    const res = await fetch(WATCH_URL + videoId + '&hl=en', { signal });
    const html = await res.text();
    const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1];
    const visitorData = html.match(/"VISITOR_DATA":"([^"]+)"/)?.[1];
    if (apiKey) {
      return { apiKey, visitorData };
    }
  } catch {
    // fall through to hardcoded key
  }
  return { apiKey: FALLBACK_API_KEY };
}

export async function fetchPlayer(
  videoId: string,
  client: InnertubeClient,
  credentials: InnertubeCredentials,
  signal?: AbortSignal,
): Promise<InnertubeResponse> {
  const body = {
    videoId,
    contentCheckOk: true,
    racyCheckOk: true,
    context: {
      client: {
        clientName: client.name,
        clientVersion: client.version,
        hl: 'en',
        gl: 'US',
        ...(credentials.visitorData ? { visitorData: credentials.visitorData } : {}),
      },
    },
    playbackContext: {
      contentPlaybackContext: { html5Preference: 'HTML5_PREF_WANTS' },
    },
  };

  const res = await fetch(`${INNERTUBE_BASE}?key=${credentials.apiKey}`, {
    method: 'POST',
    signal,
    headers: {
      'content-type': 'application/json',
      origin: 'https://www.youtube.com',
      'user-agent': client.userAgent,
      'x-youtube-client-name': String(client.clientNameId),
      'x-youtube-client-version': client.version,
      ...(credentials.visitorData ? { 'x-goog-visitor-id': credentials.visitorData } : {}),
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`Innertube player request failed: ${res.status}`);
  }
  return (await res.json()) as InnertubeResponse;
}
