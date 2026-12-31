// Nuvio's navigation bar preview (github.com/NuvioMedia/NuvioMobile, features/settings/NavigationBarPreview.kt).
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { useAppTheme, useColors } from '@/shared/theme/index';

import { BarView, useBarTabs } from './nav-bar';
import { createNavBarStore, useNavBarScroll } from './nav-bar-state';

const HEIGHT = 196;

/** A sample page with the chosen bar on it, to tap and, for Adaptive, to scroll. */
export function NavBarPreview() {
  const { navStyle, accent } = useAppTheme();
  const colors = useColors();
  const tabs = useBarTabs();
  const [selected, setSelected] = useState(0);
  // Its own store, so scrolling the sample leaves the app's bar alone.
  const [store] = useState(createNavBarStore);
  const collapsed = store((s) => s.collapsed);
  const onScroll = useNavBarScroll(store);

  return (
    <View className="gap-2 px-4 pt-4">
      <View className="overflow-hidden rounded-2xl border border-border bg-card" style={{ height: HEIGHT }}>
        <ScrollView
          nestedScrollEnabled
          onScroll={onScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: 12, paddingBottom: 80, gap: 10 }}
        >
          {[0, 1, 2, 3].map((row) => (
            <View key={row} className="flex-row gap-2.5">
              {[0, 1, 2].map((column) => (
                <LinearGradient
                  key={column}
                  // The accent with a rising alpha, as two hex digits.
                  colors={[`${accent}${(64 + ((row + column) % 4) * 30).toString(16)}`, colors.groupedCard]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ flex: 1, height: 72, borderRadius: 12 }}
                />
              ))}
            </View>
          ))}
        </ScrollView>
        {/* A flat bar sits at the bottom; a floating one places itself. */}
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top: 0, justifyContent: 'flex-end' }}>
          <BarView
            navStyle={navStyle}
            tabs={tabs}
            selected={Math.min(selected, tabs.length - 1)}
            onSelect={(name) => {
              setSelected(tabs.indexOf(name));
              store.setState({ collapsed: false });
            }}
            collapsed={collapsed}
          />
        </View>
      </View>
      <Text className="font-t3-regular text-xs text-foreground-muted">
        {navStyle === 'adaptive'
          ? 'Scroll the preview to see the labels hide.'
          : navStyle === 'native'
            ? 'The system draws the real bar, so it may look a little different.'
            : 'Tap a tab to try it.'}
      </Text>
    </View>
  );
}
