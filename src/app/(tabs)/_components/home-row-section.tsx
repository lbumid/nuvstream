import { routes } from '@/shared/navigation/routes';
import type { MediaType } from '@/shared/services/metadata/catalog.types';
import { type SectionId, useSection } from '@/shared/services/metadata/hooks';
import { ContentRow } from '@/shared/ui/content-row';
import { PosterRowSkeleton } from '@/shared/ui/skeleton/poster-skeletons';

export function HomeRowSection({ title, section, mediaType }: { title: string; section: SectionId; mediaType: MediaType }) {
  const { data, isLoading } = useSection(section, mediaType);
  if (isLoading) return <PosterRowSkeleton />;
  // A failed row is left out; the banner above already says what went wrong.
  if (!data?.length) return null;
  return <ContentRow title={title} items={data} mediaType={mediaType} seeAll={routes.catalog(mediaType, section, title)} />;
}
