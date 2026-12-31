import { useLayoutStore } from './use-layout-store';
import { useNetworkStore } from './use-network-store';

/** Data saver is on when the setting is on and the phone is on mobile data. */
export function isDataSaving(): boolean {
  return useLayoutStore.getState().dataSaver && useNetworkStore.getState().onMobileData;
}

/** Re-renders when data saver changes, so trailers and images follow the connection. */
export function useDataSaver(): boolean {
  const enabled = useLayoutStore((s) => s.dataSaver);
  const onMobileData = useNetworkStore((s) => s.onMobileData);
  return enabled && onMobileData;
}
