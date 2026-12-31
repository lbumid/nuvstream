import { View } from 'react-native';

import { useLayoutStore } from '@/shared/state/use-layout-store';
import { Skeleton } from './skeleton';

export function PosterCardSkeleton({ width: fixedWidth }: { width?: number }) {
  const posterWidth = useLayoutStore((s) => s.posterWidth);
  const width = fixedWidth ?? posterWidth;
  return (
    <View style={{ width }} className="gap-2">
      <Skeleton width={width} height={width * 1.5} className="rounded-[14px]" />
      <Skeleton width={width * 0.75} height={13} />
      <Skeleton width={width * 0.35} height={10} />
    </View>
  );
}

export function PosterRowSkeleton() {
  return (
    <View className="my-2.5">
      <View className="mb-3 px-4">
        <Skeleton width={140} height={22} />
      </View>
      <View className="flex-row gap-3 overflow-hidden px-4">
        {[0, 1, 2, 3].map((i) => (
          <PosterCardSkeleton key={i} />
        ))}
      </View>
    </View>
  );
}

export function PosterGridSkeleton({ itemWidth, count = 9 }: { itemWidth: number; count?: number }) {
  return (
    <View className="flex-row flex-wrap gap-3 px-4 pt-3">
      {Array.from({ length: count }, (_, i) => (
        <PosterCardSkeleton key={i} width={itemWidth} />
      ))}
    </View>
  );
}
