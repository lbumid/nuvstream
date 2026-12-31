import { useRef, useState } from 'react';
import { FlatList, View, useWindowDimensions } from 'react-native';

import { SegmentedControl } from '@/shared/ui/controls';
import { Screen } from '@/shared/ui/screen';

import { ListsScreen } from '../lists';
import { DownloadsScreen } from './downloads';

type Section = 'lists' | 'downloads';
const SECTIONS: [Section, string][] = [
  ['lists', 'Collections'],
  ['downloads', 'Downloads'],
];

/** The bottom-bar Lists tab: saved lists and downloads. Tap the control or swipe between them. */
export default function ListsTab() {
  const { width } = useWindowDimensions();
  const [section, setSection] = useState<Section>('lists');
  const [pagerHeight, setPagerHeight] = useState(0);
  const pagerRef = useRef<FlatList<Section>>(null);

  const choose = (next: Section) => {
    setSection(next);
    pagerRef.current?.scrollToIndex({ index: SECTIONS.findIndex(([key]) => key === next), animated: true });
  };

  return (
    <Screen title="Collections" back={false}>
      <View className="px-4 pb-3 pt-2">
        <SegmentedControl options={SECTIONS} value={section} onChange={choose} />
      </View>
      <View className="flex-1" onLayout={(e) => setPagerHeight(e.nativeEvent.layout.height)}>
        {pagerHeight > 0 ? (
          <FlatList
            ref={pagerRef}
            data={SECTIONS.map(([key]) => key)}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(key) => key}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            onMomentumScrollEnd={(e) => {
              const i = Math.round(e.nativeEvent.contentOffset.x / width);
              setSection(SECTIONS[i]?.[0] ?? 'lists');
            }}
            renderItem={({ item }) => (
              <View style={{ width, height: pagerHeight }}>
                {item === 'lists' ? <ListsScreen back={false} embedded /> : <DownloadsScreen back={false} embedded />}
              </View>
            )}
          />
        ) : null}
      </View>
    </Screen>
  );
}
