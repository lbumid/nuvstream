import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackButton } from './back-button';

const BAR_HEIGHT = 56;

type Props = {
  title: string;
  /** Off for the tab screens, which have nothing to go back to. */
  back?: boolean;
  /** Controls at the right of the header, such as a page's main switch. */
  headerRight?: ReactNode;
  embedded?: boolean;
  children: ReactNode;
};

/** A page with a transparent header: the same round back button as the details page, and the title beside it. */
export function Screen({ title, back = true, headerRight, embedded = false, children }: Props) {
  const insets = useSafeAreaInsets();
  // Inside another page's content, such as a tab: no header of its own.
  if (embedded) return <View className="flex-1 overflow-hidden">{children}</View>;
  return (
    <View className="flex-1 bg-screen">
      <View className="flex-row items-center gap-3 px-4" style={{ paddingTop: insets.top, height: insets.top + BAR_HEIGHT }}>
        {back ? <BackButton /> : null}
        <Text numberOfLines={1} className="flex-1 font-t3-bold text-xl text-foreground">
          {title}
        </Text>
        {headerRight}
      </View>
      <View className="flex-1 overflow-hidden">{children}</View>
    </View>
  );
}
