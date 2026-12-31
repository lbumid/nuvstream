import { NativeTabs } from 'expo-router/native-tabs';
import type { ImageSourcePropType } from 'react-native';

import { type TabName, useAppTheme, useColors, useTypography } from '@/shared/theme/index';

// Lucide icons drawn to PNG, as the native bar takes images rather than views.
const TABS: Record<TabName | 'settings', [string, ImageSourcePropType]> = {
  index: ['Home', require('../../../assets/tabs/home.png')],
  search: ['Search', require('../../../assets/tabs/search.png')],
  lists: ['Collections', require('../../../assets/tabs/lists.png')],
  extensions: ['Extensions', require('../../../assets/tabs/extensions.png')],
  settings: ['Settings', require('../../../assets/tabs/settings.png')],
};

/** The system's own bottom navigation bar, in theme colors. */
export default function TabsLayout() {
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
