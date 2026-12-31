import { Image } from 'expo-image';
import { useState } from 'react';
import { FlatList, useWindowDimensions, View } from 'react-native';

import { FullScreenModal } from '@/shared/ui/full-screen-modal';

/** Swipe through photos. `index` is the one to open on, or null when closed. */
export function ImageViewer({ uris, index, onClose }: { uris: string[]; index: number | null; onClose: () => void }) {
  if (index === null || uris.length === 0) return null;
  return <Pages uris={uris} start={Math.min(index, uris.length - 1)} onClose={onClose} />;
}

function Pages({ uris, start, onClose }: { uris: string[]; start: number; onClose: () => void }) {
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(start);
  const [height, setHeight] = useState(0);

  return (
    <FullScreenModal visible title={`${index + 1} / ${uris.length}`} onClose={onClose}>
      <View className="flex-1" onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
        <FlatList
          data={uris}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(uri) => uri}
          initialScrollIndex={start}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item }) => (
            <View style={{ width, height }}>
              <Image source={item} style={{ width: '100%', height: '100%' }} contentFit="contain" transition={150} />
            </View>
          )}
        />
      </View>
    </FullScreenModal>
  );
}
