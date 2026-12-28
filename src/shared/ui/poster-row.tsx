import type { ReactNode } from 'react';
import { ScrollView } from 'react-native';

/** A plain horizontal scroller for short rows, which grow to the height of their cards. */
export function PosterRow({ children, padded = false }: { children: ReactNode; padded?: boolean }) {
  return (
    <ScrollView
      horizontal
      nestedScrollEnabled
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 12, paddingHorizontal: padded ? 16 : 0 }}
    >
      {children}
    </ScrollView>
  );
}
