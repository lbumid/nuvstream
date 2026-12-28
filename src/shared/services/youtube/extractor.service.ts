import {
  ANDROID_CLIENT,
  IOS_CLIENT,
  fetchCredentials,
  fetchPlayer,
  type InnertubeClient,
  type InnertubeResponse,
  type RawFormat,
} from "./innertube.service";
import { dashDataUri } from "./dash";
import type { TrailerStream } from "./types";

const CLIENT_CASCADE: InnertubeClient[] = [ANDROID_CLIENT, IOS_CLIENT];

export function extractVideoId(input: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?(?:.*&)?v=)([\w-]{11})/,
    /(?:youtu\.be\/)([\w-]{11})/,
    /(?:youtube\.com\/embed\/)([\w-]{11})/,
    /(?:youtube\.com\/shorts\/)([\w-]{11})/,
    /(?:youtube\.com\/live\/)([\w-]{11})/,
    /^([\w-]{11})$/,
  ];
  for (const p of patterns) {
    const m = input.match(p);
    if (m) return m[1];
  }
  return null;
}

function scoreFormat(f: RawFormat): number {
  const height = f.height ?? 0;
  const fps = f.fps ?? 0;
  const bitrate = f.bitrate ?? 0;
  const noNSig = f.url && !/[?&]n=/.test(f.url) ? 1e12 : 0;
  return height * 1e9 + fps * 1e6 + bitrate + noNSig;
}

function pickMuxedFormat(
  formats: RawFormat[] | undefined,
): TrailerStream | null {
  if (!formats?.length) return null;
  const playable = formats.filter(
    (f) => f.mimeType?.startsWith("video/mp4") && f.url,
  );
  if (!playable.length) return null;
  playable.sort((a, b) => scoreFormat(b) - scoreFormat(a));
  const best = playable[0];
  return {
    url: best.url!,
    mime: "mp4",
    height: best.height,
    fps: best.fps,
    bitrate: best.bitrate,
  };
}

interface HlsVariant {
  url: string;
  bandwidth: number;
  width?: number;
  height?: number;
}

function parseHlsMaster(master: string, baseUrl: string): HlsVariant[] {
  const lines = master.split(/\r?\n/);
  const variants: HlsVariant[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.startsWith("#EXT-X-STREAM-INF:")) continue;
    const bandwidth = Number(line.match(/BANDWIDTH=(\d+)/)?.[1] ?? 0);
    const res = line.match(/RESOLUTION=(\d+)x(\d+)/);
    const uriLine = lines[i + 1];
    if (!uriLine || uriLine.startsWith("#")) continue;
    variants.push({
      url: new URL(uriLine, baseUrl).toString(),
      bandwidth,
      width: res ? Number(res[1]) : undefined,
      height: res ? Number(res[2]) : undefined,
    });
  }
  return variants;
}

async function pickHlsStream(
  manifestUrl: string,
  signal?: AbortSignal,
): Promise<TrailerStream | null> {
  try {
    const res = await fetch(manifestUrl, { signal });
    const master = await res.text();
    const variants = parseHlsMaster(master, manifestUrl);
    if (!variants.length) return null;
    variants.sort(
      (a, b) => (b.height ?? 0) - (a.height ?? 0) || b.bandwidth - a.bandwidth,
    );
    const best = variants[0];
    return {
      url: best.url,
      mime: "hls",
      height: best.height,
      bitrate: best.bandwidth,
    };
  } catch {
    return null;
  }
}

async function resolveFromResponse(
  response: InnertubeResponse,
  signal?: AbortSignal,
): Promise<TrailerStream | null> {
  const data = response.streamingData;
  if (!data) return null;
  if (data.hlsManifestUrl) {
    const hls = await pickHlsStream(data.hlsManifestUrl, signal);
    if (hls) return hls;
  }
  const muxed = pickMuxedFormat(data.formats);
  if (muxed) return muxed;
  if (data.hlsManifestUrl) {
    const hls = await pickHlsStream(data.hlsManifestUrl, signal);
    if (hls) return hls;
  }
  const dash = dashDataUri(data.adaptiveFormats);
  return dash ? { url: dash.uri, mime: "dash", height: dash.height } : null;
}

export async function extractTrailerStream(
  videoId: string,
  signal?: AbortSignal,
): Promise<TrailerStream | null> {
  const credentials = await fetchCredentials(videoId, signal);
  for (const client of CLIENT_CASCADE) {
    if (signal?.aborted) return null;
    try {
      const response = await fetchPlayer(videoId, client, credentials, signal);
      const stream = await resolveFromResponse(response, signal);
      if (stream) return stream;
    } catch {
      // try next client
    }
  }
  return null;
}
