import { createContext, use, useCallback, useRef } from 'react';
import type { NativeScrollEvent } from 'react-native';
import { create } from 'zustand';

/** The floating bar's full height plus its gap below. */
export const FLOATING_BAR_SPACE = 72;

/** How much of a tab page's bottom the floating bar covers; nothing anywhere else. */
export const NavBarInsetContext = createContext(0);
export const useNavBarInset = () => use(NavBarInsetContext);

/** Whether scrolling has put the adaptive bar's labels away. */
export const createNavBarStore = () => create(() => ({ collapsed: false }));
export const useNavBarStore = createNavBarStore();

const THRESHOLD = 60;

type ScrollEvent = NativeScrollEvent | { nativeEvent: NativeScrollEvent };

/** An `onScroll` handler for a tab page: down hides the adaptive bar's labels, up brings them back. */
export function useNavBarScroll(store = useNavBarStore): (event: ScrollEvent) => void {
  const last = useRef(0);
  const travelled = useRef(0);
  return useCallback((event: ScrollEvent) => {
    const y = 'nativeEvent' in event ? event.nativeEvent.contentOffset.y : event.contentOffset.y;
    const delta = y - last.current;
    last.current = y;
    // A turn in direction starts the count again.
    travelled.current = delta * travelled.current < 0 ? delta : travelled.current + delta;
    const collapsed = y > 0 && (travelled.current > THRESHOLD || (travelled.current >= -THRESHOLD && store.getState().collapsed));
    if (collapsed !== store.getState().collapsed) store.setState({ collapsed });
  }, [store]);
}
