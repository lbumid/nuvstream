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

type NuvstreamEngine = {
  getNuvioStreams(
    code: string,
    tmdbId: string,
    mediaType: string,
    season: number | null,
    episode: number | null
  ): Promise<string>;
  testLoadNuvio(code: string): Promise<boolean>;
  testLoadCloudstream(pathOrUri: string): Promise<string[]>;
  setFileReadOnly(pathOrUri: string): Promise<boolean>;
  getSafeModeState(): Promise<SafeModeState>;
  exitSafeMode(): Promise<SafeModeState>;
  probeCloudstream(url: string, sha256: string, query: string): Promise<CloudstreamProbe>;
};

export default requireNativeModule<NuvstreamEngine>('NuvstreamEngine');
