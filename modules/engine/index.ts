import { requireNativeModule } from 'expo';

export type CloudstreamProbe = {
  provider: string;
  results: number;
  links: number;
  status: number;
  contentType: string | null;
  okhttp: string;
};

type NuvstreamEngine = {
  getNuvioStreams(
    code: string,
    tmdbId: string,
    mediaType: string,
    season: number | null,
    episode: number | null
  ): Promise<string>;
  probeCloudstream(url: string, sha256: string, query: string): Promise<CloudstreamProbe>;
};

export default requireNativeModule<NuvstreamEngine>('NuvstreamEngine');
