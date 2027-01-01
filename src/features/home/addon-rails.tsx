import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';

import { routes } from '@/shared/navigation/routes';
import {
  type AddonCatalogRef,
  catalogTitle,
  createLimit,
  homeCatalogs,
  loadCatalog,
} from '@/shared/services/addons/catalog';
import { fetchAddonJson } from '@/shared/services/addons/load';
import { PosterRail } from '@/shared/ui/content-row';
import { PosterCard } from '@/shared/ui/poster-card';

import { useAddons } from './use-addons';

const MAX_RAILS = 40;
const limit = createLimit(3);

/** A row that is still loading, failed or is empty shows nothing. */
function Rail({ addon, catalog }: AddonCatalogRef) {
  const title = catalogTitle(catalog);
  const { data } = useQuery({
    queryKey: ['addon-catalog', addon.id, catalog.type, catalog.id],
    queryFn: ({ signal }) => limit(() => loadCatalog(addon, catalog, [], fetchAddonJson), signal),
    retry: false,
  });
  if (!data?.items.length) return null;
  return (
    <PosterRail
      title={title}
      seeAll={routes.addonCatalog(addon.id, catalog.type, catalog.id, title)}
      data={data.items}
      keyOf={(item) => `${item.type}:${item.id}`}
      renderCard={(item) => (
        <PosterCard
          title={item.name}
          posterUrl={item.poster}
          onPress={() => router.push(routes.addonTitle(addon.id, item.type, item.id, item.name))}
        />
      )}
    />
  );
}

/** One row for each catalog of the enabled add-ons. */
export function AddonRails() {
  const addons = useAddons();
  return homeCatalogs(addons ?? [])
    .slice(0, MAX_RAILS)
    .map(({ addon, catalog }) => <Rail key={`${addon.id}:${catalog.type}:${catalog.id}`} addon={addon} catalog={catalog} />);
}
