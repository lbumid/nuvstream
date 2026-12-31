import * as Network from 'expo-network';
import { create } from 'zustand';

/** Whether the phone is on mobile data right now, as far as the OS says. */
export const useNetworkStore = create<{ onMobileData: boolean }>(() => ({ onMobileData: false }));

let started = false;

/** Watches the connection for the life of the app. Safe to call more than once. */
export function startNetworkWatch(): void {
  if (started) return;
  started = true;
  const update = (type: Network.NetworkStateType | undefined) =>
    useNetworkStore.setState({ onMobileData: type === Network.NetworkStateType.CELLULAR });
  Network.getNetworkStateAsync()
    .then((state) => update(state.type))
    .catch(() => undefined);
  Network.addNetworkStateListener((state) => update(state.type));
}
