import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { type Dub, episodesOfDub, hasBothDubs } from '@/shared/services/matching/dub';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { keyScope, providerNamed } from '@/shared/services/providers/providers';
import { cloudstreamLoad } from '@/shared/services/sources/platform';
import type { CloudstreamEpisode } from '@/shared/services/sources/types';
import { Button, Notice, SegmentedControl } from '@/shared/ui/controls';
import { DetailsSkeleton } from '@/shared/ui/skeleton/page-skeletons';

import { useBackdropHeight } from './details-hero-section';
import { type PageEpisode, TitlePage } from './title-page';
import type { PlayTarget } from './use-source-picker';
import { useTitleProgress } from './use-title-progress';

/** A title that a CloudStream extension lists, laid out like a TMDB title. */
export function ExtensionDetailsScreen({
  pluginId,
  url,
  title,
  provider,
}: {
  pluginId: string;
  url: string;
  title: string;
  provider?: string;
}) {
  const backdropHeight = useBackdropHeight();
  const [pickedDub, setPickedDub] = useState<Dub | null>(null);

  const page = useQuery({
    queryKey: ['extension-title', pluginId, url, provider ?? null],
    queryFn: async () => {
      const manager = await getPluginManager();
      const plugin = manager.listInstalledPlugins().find((p) => p.id === pluginId);
      if (!plugin) throw new Error('CloudStream extension is not installed.');
      const target = providerNamed(plugin, provider);
      const meta = await cloudstreamLoad(plugin, url, target.engineName);
      return { ...meta, scope: keyScope(target), engineName: target.engineName ?? undefined };
    },
  });
  const scope = page.data?.scope ?? pluginId;
  const mediaKey = `cs:${scope}:${url}`;
  const progress = useTitleProgress(mediaKey);

  if (page.isError) {
    return (
      <View className="flex-1 justify-center gap-3 bg-screen p-6">
        <Notice text={page.error.message} />
        <Button label="Try again" variant="secondary" onPress={() => void page.refetch()} />
      </View>
    );
  }
  const meta = page.data;
  if (!meta) return <DetailsSkeleton backdropHeight={backdropHeight} />;

  const name = meta.name || title;
  const info = {
    title: name,
    posterUrl: meta.posterUrl,
    library: { mediaKey, pluginId, pageUrl: url, provider: meta.engineName },
    description: meta.plot,
    ...(/anime|ova/i.test(meta.type) ? { animeTitles: [name] } : {}),
  };
  // Left out for the first provider, so that refs match the ones saved before.
  const otherScope = scope === pluginId ? undefined : scope;
  const ref = (data: string) => ({ kind: 'cloudstream' as const, pluginId, provider: meta.provider, scope: otherScope, data });
  // Starts on the dub that was watched last, so that it can be continued.
  const dub =
    pickedDub ?? meta.episodes.find((e) => `cs:${scope}:${e.data}` === progress[0]?.resumeKey)?.dub ?? 'subbed';
  const episodes = episodesOfDub(meta.episodes, dub);

  const episodeTarget = (episode: CloudstreamEpisode, index: number): PlayTarget => {
    const number = episode.episode ?? index + 1;
    const label = `${episode.season ? `S${episode.season}` : ''}E${number}`;
    return {
      heading: `${name} ${label}`,
      ref: ref(episode.data),
      meta: {
        key: mediaKey,
        kind: 'series',
        showTitle: name,
        posterUrl: meta.posterUrl,
        resumeKey: `cs:${scope}:${episode.data}`,
        season: episode.season,
        episode: number,
        episodeName: episode.name,
      },
      info: {
        ...info,
        episodeLine: [label, episode.name].filter(Boolean).join(' • '),
        series: { kind: 'cloudstream', pluginId, provider: meta.provider, scope: otherScope, episodes, data: episode.data },
      },
    };
  };

  const movie: PlayTarget | null =
    meta.episodes.length === 0 && meta.dataUrl
      ? {
          heading: name,
          ref: ref(meta.dataUrl),
          meta: { key: mediaKey, kind: 'movie', showTitle: name, posterUrl: meta.posterUrl, resumeKey: `cs:${scope}:${meta.dataUrl}` },
          info,
        }
      : null;

  const rows: PageEpisode[] = episodes.map((episode, index) => {
    const target = episodeTarget(episode, index);
    return {
      target,
      season: episode.season || null,
      title: episode.name ?? `Episode ${target.meta.episode}`,
      imageUrl: meta.posterUrl,
      date: null,
      overview: null,
    };
  });

  return (
    <TitlePage
      name={name}
      backdropUrl={meta.posterUrl}
      metaLine={[meta.year, meta.provider]}
      plot={meta.plot}
      mediaKey={mediaKey}
      movie={movie}
      episodes={rows}
      controls={
        hasBothDubs(meta.episodes) ? (
          <View className="mt-7 px-4">
            <SegmentedControl
              options={[
                ['subbed', 'Subbed'],
                ['dubbed', 'Dubbed'],
              ]}
              value={dub}
              onChange={setPickedDub}
            />
          </View>
        ) : null
      }
    />
  );
}
