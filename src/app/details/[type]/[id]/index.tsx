import { useLocalSearchParams } from 'expo-router';

import { DetailsScreen } from '@/features/details/details.screen';
import { ExtensionDetailsScreen } from '@/features/details/extension-details.screen';

export default function DetailsRoute() {
  const { type, id, url, title } = useLocalSearchParams<{ type: string; id: string; url?: string; title?: string }>();
  // A title from an extension has no TMDB id: `id` is the plugin and `url` its page.
  if (type === 'extension') return <ExtensionDetailsScreen pluginId={id} url={url ?? ''} title={title ?? 'Details'} />;
  return <DetailsScreen type={type === 'tv' ? 'tv' : 'movie'} titleId={Number(id)} />;
}
