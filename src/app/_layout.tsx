import '../../global.css';

import { Stack } from 'expo-router';

export default function RootLayout() {
  return (
    <Stack screenOptions={{ headerTitle: 'Nuvstream' }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="details" options={{ headerTitle: 'Details' }} />
      <Stack.Screen name="player" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
      <Stack.Screen name="phase0" options={{ headerTitle: 'Phase 0 Diagnostics' }} />
    </Stack>
  );
}
