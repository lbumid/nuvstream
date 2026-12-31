import { View } from 'react-native';

import { PosterRowSkeleton } from './poster-skeletons';
import { Skeleton } from './skeleton';

/** Matches HeroCarousel: same height, rounded bottom, and the title, pill and dots stacked at the bottom. */
export function HeroSkeleton({ height }: { height: number }) {
  return (
    <View style={{ height }} className="overflow-hidden rounded-b-[28px] bg-screen">
      <Skeleton width="100%" height="100%" className="rounded-none" />
      <View className="absolute bottom-0 left-0 right-0 items-center px-6 pb-[18px]">
        <Skeleton width="68%" height={34} className="rounded-lg" />
        <Skeleton width="45%" height={14} className="mt-3 rounded-md" />
        <Skeleton width={150} height={44} className="mt-3.5 rounded-full" />
        <View className="mt-3 flex-row gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} width={i === 0 ? 18 : 6} height={6} className="rounded-full" />
          ))}
        </View>
      </View>
    </View>
  );
}

/** Matches DetailsScreen block for block: backdrop, title and meta overlapping its bottom edge, the action row, then synopsis. */
export function DetailsSkeleton({ backdropHeight }: { backdropHeight: number }) {
  return (
    <View className="flex-1 bg-screen">
      <Skeleton width="100%" height={backdropHeight} className="rounded-none" />
      {/* Same margins as the page: title and meta in the overlap, then the action row and synopsis, each on its own. */}
      <View className="-mt-8 px-4">
        <View className="mb-2 items-center">
          <Skeleton width="60%" height={34} className="rounded-lg" />
        </View>
        <View className="mt-3 items-center">
          <Skeleton width="40%" height={14} />
        </View>
      </View>
      <View className="mt-4 w-full max-w-[420px] flex-row items-center self-center px-4" style={{ height: 52 }}>
        <Skeleton width="auto" height={52} className="flex-1 rounded-full" />
        <Skeleton width={52} height={52} className="ml-3 rounded-full" />
      </View>
      <View className="mt-3 gap-1.5 px-4">
        <Skeleton width="100%" height={14} />
        <Skeleton width="95%" height={14} />
        <Skeleton width="60%" height={14} />
      </View>
      <View className="mt-7">
        <PosterRowSkeleton />
      </View>
    </View>
  );
}

export function PersonSkeleton() {
  return (
    <View className="flex-1 gap-4 bg-screen px-4 pt-16">
      <View className="flex-row gap-4">
        <Skeleton width={128} height={192} className="rounded-2xl" />
        <View className="flex-1 gap-3 pt-2">
          <Skeleton width={96} height={20} className="rounded-full" />
          <Skeleton width="80%" height={28} />
          <Skeleton width="100%" height={16} />
          <Skeleton width="66%" height={16} />
        </View>
      </View>
      <View className="-mx-4">
        <PosterRowSkeleton />
        <PosterRowSkeleton />
      </View>
    </View>
  );
}

export function EpisodeRowSkeleton({ count = 5 }: { count?: number }) {
  return (
    <View>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} className="flex-row gap-3 border-b border-border px-4 py-3">
          <Skeleton width={112} height={64} className="rounded-xl" />
          <View className="flex-1 gap-2">
            <Skeleton width="65%" height={14} />
            <Skeleton width="30%" height={10} />
            <Skeleton width="90%" height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}
