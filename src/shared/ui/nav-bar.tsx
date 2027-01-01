// Nuvio's navigation bar styles (github.com/NuvioMedia/NuvioMobile, core/ui/NavigationBar.kt).
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
import { Keyboard, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type NavStyle, type TabName, useAppTheme, useColors, useTypography } from '@/shared/theme/index';
import { Pressable } from '@/shared/ui/pressable';

import { HouseIcon, type Icon, LibraryIcon, PuzzleIcon, SearchIcon, SettingsIcon } from './icons';
import { useNavBarStore } from './nav-bar-state';

const TABS: Record<TabName | 'settings', [string, Icon]> = {
  index: ['Home', HouseIcon],
  search: ['Search', SearchIcon],
  lists: ['Collections', LibraryIcon],
  extensions: ['Extensions', PuzzleIcon],
  settings: ['Settings', SettingsIcon],
};

type BarTab = TabName | 'settings';

/** The tabs on the bar, in the chosen order. */
export function useBarTabs(): BarTab[] {
  const { tabOrder, hiddenTabs } = useAppTheme();
  return [...tabOrder, 'settings' as const].filter(
    (name) => name === 'settings' || (name !== 'extensions' && !hiddenTabs.includes(name)),
  );
}

function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}

export function NavBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const { navStyle } = useAppTheme();
  const insets = useSafeAreaInsets();
  const keyboardOpen = useKeyboardOpen();
  const collapsed = useNavBarStore((s) => s.collapsed);
  const tabs = useBarTabs();
  const current = state.routes[state.index]?.name;

  // Arriving on another page shows the labels again.
  useEffect(() => useNavBarStore.setState({ collapsed: false }), [current, navStyle]);

  if (keyboardOpen) return null;

  const select = (name: BarTab) => {
    const route = state.routes.find((r) => r.name === name);
    if (!route) return;
    const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (name !== current && !event.defaultPrevented) navigateToTab(route.key);
  };

  return (
    <BarView
      navStyle={navStyle}
      tabs={tabs}
      selected={tabs.findIndex((name) => name === current)}
      onSelect={select}
      collapsed={collapsed}
      bottomInset={insets.bottom}
    />
  );
}

type BarProps = {
  navStyle: NavStyle;
  tabs: BarTab[];
  selected: number;
  onSelect: (name: BarTab) => void;
  collapsed: boolean;
  /** The system bar below, which the preview does not have. */
  bottomInset?: number;
};

/** How each style looks. Native is only drawn here for the preview; the app uses the system's own. */
export function BarView({ navStyle, tabs, selected, onSelect, collapsed, bottomInset = 0 }: BarProps) {
  const colors = useColors();
  const { fonts } = useTypography();
  const [width, setWidth] = useState(0);
  const flat = navStyle === 'classic' || navStyle === 'native';

  const labelled = navStyle === 'expanded' || (navStyle === 'adaptive' && !collapsed);
  const labels = useSharedValue(0);
  const pill = useSharedValue(0);
  const itemWidth = tabs.length > 0 ? width / tabs.length : 0;

  // Animated values are driven from effects: reanimated ignores dependency arrays on native.
  useEffect(() => {
    labels.value = withTiming(labelled ? 1 : 0, { duration: 180 });
  }, [labelled, labels]);
  useEffect(() => {
    pill.value = withTiming(selected * itemWidth, { duration: 150 });
  }, [selected, itemWidth, pill]);

  const barStyle = useAnimatedStyle(() => ({ height: 48 + 16 * labels.value, marginHorizontal: 58 - 30 * labels.value }));
  const labelStyle = useAnimatedStyle(() => ({ height: 16 * labels.value, opacity: labels.value }));
  const pillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: pill.value }] }));

  const items = tabs.map((name, i) => {
    const [label, TabIcon] = TABS[name];
    const active = i === selected;
    const color = active ? colors.primary : colors.muted;
    const text = { color, fontFamily: active ? fonts.bold : fonts.regular, fontSize: 11, lineHeight: 16 };
    return (
      <Pressable
        key={name}
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected: active }}
        onPress={() => onSelect(name)}
        className={`flex-1 items-center justify-center ${navStyle === 'classic' ? 'py-3.5' : ''} ${navStyle === 'native' ? 'gap-1 py-2.5' : ''}`}
      >
        {navStyle === 'native' ? (
          <>
            <View className={`rounded-full px-4 py-1 ${active ? 'bg-grouped-card' : ''}`}>
              <TabIcon size={22} color={color} />
            </View>
            <Text numberOfLines={1} style={[text, { color: active ? colors.foreground : colors.muted, fontFamily: fonts.medium }]}>
              {label}
            </Text>
          </>
        ) : (
          <TabIcon size={flat ? 24 : 26} color={color} />
        )}
        {flat ? null : (
          <Animated.View style={[labelStyle, { overflow: 'hidden' }]}>
            <Animated.Text numberOfLines={1} style={text}>
              {label}
            </Animated.Text>
          </Animated.View>
        )}
      </Pressable>
    );
  });

  if (flat) {
    return (
      <View
        className={`flex-row px-2 ${navStyle === 'classic' ? 'border-t border-border bg-screen' : 'bg-header'}`}
        style={{ paddingBottom: bottomInset }}
      >
        {items}
      </View>
    );
  }

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: bottomInset + 8 }}>
      <Animated.View style={[barStyle, { maxWidth: 400, borderRadius: 32, overflow: 'hidden' }]}>
        <View className="absolute inset-0 rounded-full border border-border bg-grouped-card opacity-95" />
        <View className="flex-1 flex-row px-1.5" onLayout={(e) => setWidth(e.nativeEvent.layout.width - 12)}>
          {selected >= 0 && itemWidth > 0 ? (
            <Animated.View style={[pillStyle, { position: 'absolute', left: 6, top: 4, bottom: 4, width: itemWidth }]}>
              <View className="flex-1 rounded-full bg-primary opacity-15" />
            </Animated.View>
          ) : null}
          {items}
        </View>
      </Animated.View>
    </View>
  );
}
