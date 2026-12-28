export interface TrailerStream {
  url: string;
  mime: 'mp4' | 'hls' | 'dash';
  height?: number;
  fps?: number;
  bitrate?: number;
}

export type TrailerResolution =
  | { status: 'ready'; stream: TrailerStream }
  | { status: 'failed'; error: string };
