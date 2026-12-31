import { Tabs } from 'expo-router/js-tabs';
import { NativeTabs } from 'expo-router/native-tabs';
import type { ImageSourcePropType } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TABS as APP_TABS, type TabName, useAppTheme, useColors, useTypography } from '@/shared/theme/index';
import { NavBar } from '@/shared/ui/nav-bar';
import { FLOATING_BAR_SPACE, NavBarInsetContext } from '@/shared/ui/nav-bar-state';

// Lucide icons drawn to PNG, as the native bar takes images rather than views.
const TABS: Record<TabName | 'settings', [string, ImageSourcePropType]> = {
  index: ['Home', require('../../../assets/tabs/home.png')],
  search: ['Search', require('../../../assets/tabs/search.png')],
  lists: ['Collections', require('../../../assets/tabs/lists.png')],
  extensions: ['Extensions', require('../../../assets/tabs/extensions.png')],
  settings: ['Settings', require('../../../assets/tabs/settings.png')],
};

export default function TabsLayout() {
  const { navStyle } = useAppTheme();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  if (navStyle === 'native') return <NativeBar />;
  // The floating bar lies over the pages, so they leave room for it. The classic one takes its own.
  return (
    <NavBarInsetContext value={navStyle === 'classic' ? 0 : insets.bottom + FLOATING_BAR_SPACE}>
      <Tabs tabBar={(props) => <NavBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.screen } }}>
        {/* A page left undeclared is not drawn at all. */}
        {[...APP_TABS, 'settings'].map((name) => (
          <Tabs.Screen key={name} name={name} />
        ))}
      </Tabs>
    </NavBarInsetContext>
  );
}

/** The system's own bottom navigation bar, in theme colors. */
function NativeBar() {
  const colors = useColors();
  const { fonts } = useTypography();
  const { tabOrder, hiddenTabs } = useAppTheme();
  return (
    <NativeTabs
      backgroundColor={colors.header}
      indicatorColor={colors.groupedCard}
      rippleColor={colors.subtleStrong}
      iconColor={{ default: colors.muted, selected: colors.primary }}
      labelStyle={{
        default: { color: colors.muted, fontFamily: fonts.medium },
        selected: { color: colors.foreground, fontFamily: fonts.medium },
      }}
      labelVisibilityMode="labeled"
    >
      {[...tabOrder, 'settings' as const].map((name) => (
        <NativeTabs.Trigger key={name} name={name} hidden={name !== 'settings' && (name === 'extensions' || hiddenTabs.includes(name))}>
          <NativeTabs.Trigger.Icon src={TABS[name][1]} />
          <NativeTabs.Trigger.Label>{TABS[name][0]}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
