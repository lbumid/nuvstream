import { View } from 'react-native';

import { PosterRowSkeleton } from './poster-skeletons';
import { Skeleton } from './skeleton';

export function HeroSkeleton({ height }: { height: number }) {
  return (
    <View style={{ height }}>
      <Skeleton width="100%" height="100%" className="rounded-none" />
      <View className="absolute bottom-8 left-0 right-0 items-center gap-3">
        <Skeleton width={220} height={52} className="rounded-lg bg-card" />
        <Skeleton width={160} height={14} className="rounded-md bg-card" />
        <Skeleton width={160} height={46} className="rounded-full bg-card" />
      </View>
    </View>
  );
}

export function DetailsSkeleton({ backdropHeight }: { backdropHeight: number }) {
  return (
    <View className="flex-1 bg-screen">
      <Skeleton width="100%" height={backdropHeight} className="rounded-none" />
      <View className="gap-6 px-4 pt-4">
        <View className="items-center gap-3">
          <Skeleton width={260} height={40} className="rounded-lg" />
          <Skeleton width={180} height={14} />
        </View>
        <View className="flex-row justify-center gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} width={50} height={50} className="rounded-2xl" />
          ))}
        </View>
        <View className="gap-2">
          <Skeleton width="100%" height={14} />
          <Skeleton width="95%" height={14} />
          <Skeleton width="60%" height={14} />
        </View>
      </View>
      <PosterRowSkeleton />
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
