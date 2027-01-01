import { useLocalSearchParams } from 'expo-router';

import { AddonTitleScreen } from '@/features/details/addon-details.screen';
import { DetailsScreen } from '@/features/details/details.screen';
import { ExtensionDetailsScreen } from '@/features/details/extension-details.screen';

export default function DetailsRoute() {
  const { type, id, url, title, itemType, itemId, provider } = useLocalSearchParams<{
    type: string;
    id: string;
    url?: string;
    title?: string;
    itemType?: string;
    itemId?: string;
    provider?: string;
  }>();
  // A title from an add-on: `id` is the add-on.
  if (type === 'addon') return <AddonTitleScreen addonId={id} type={itemType ?? 'movie'} itemId={itemId ?? ''} title={title ?? 'Details'} />;
  // A title from an extension has no TMDB id: `id` is the plugin and `url` its page.
  if (type === 'extension') return <ExtensionDetailsScreen pluginId={id} url={url ?? ''} title={title ?? 'Details'} provider={provider} />;
  return <DetailsScreen type={type === 'tv' ? 'tv' : 'movie'} titleId={Number(id)} />;
}
