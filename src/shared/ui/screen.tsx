// The Android header and body card of the T3 Code mobile app (MIT; see src/shared/theme/T3CODE-LICENSE).
import { RNHostView, Text as NativeText, TopAppBar } from '@expo/ui/jetpack-compose';
import { fillMaxWidth, height } from '@expo/ui/jetpack-compose/modifiers';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColors, useTypography } from '@/shared/theme/index';

import { ArrowLeftIcon } from './icons';
import { NativeHost } from './native-host';

const BAR_HEIGHT = 56;

type Props = {
  title: string;
  /** Off for the tab screens, which have nothing to go back to. */
  back?: boolean;
  children: ReactNode;
};

export function Screen({ title, back = true, children }: Props) {
  const colors = useColors();
  const { scale } = useTypography();
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-1 bg-header">
      <View style={{ paddingTop: Math.max(insets.top, 12), paddingBottom: 7 }}>
        <NativeHost style={{ width: '100%', height: BAR_HEIGHT }}>
          <TopAppBar
            windowInsets={{}}
            modifiers={[fillMaxWidth(), height(BAR_HEIGHT)]}
            colors={{
              containerColor: colors.header,
              titleContentColor: colors.headerForeground,
              navigationIconContentColor: colors.headerForeground,
            }}
          >
            <TopAppBar.Title>
              <NativeText
                color={colors.headerForeground}
                maxLines={1}
                overflow="ellipsis"
                style={{ fontSize: Math.round(21 * scale), lineHeight: Math.round(28 * scale) }}
              >
                {title}
              </NativeText>
            </TopAppBar.Title>
            {back ? (
              <TopAppBar.NavigationIcon>
                <RNHostView matchContents>
                  <Pressable
                    onPress={() => router.back()}
                    accessibilityRole="button"
                    accessibilityLabel="Navigate up"
                    android_ripple={{ color: colors.subtleStrong, borderless: true, radius: 22 }}
                    style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <ArrowLeftIcon size={24} color={colors.headerForeground} />
                  </Pressable>
                </RNHostView>
              </TopAppBar.NavigationIcon>
            ) : null}
          </TopAppBar>
        </NativeHost>
      </View>
      <View className="flex-1 overflow-hidden rounded-t-[28px] bg-screen">{children}</View>
    </View>
  );
}
