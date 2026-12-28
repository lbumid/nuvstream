import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Tabs } from 'expo-router';

import { fonts, useColors } from '@/shared/ui/theme';

const icon = (name: keyof typeof MaterialIcons.glyphMap) =>
  function TabIcon({ color }: { color: unknown }) {
    return <MaterialIcons name={name} size={24} color={color as string} />;
  };

export default function TabsLayout() {
  const colors = useColors();
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.screen },
        headerTintColor: colors.foreground,
        headerTitleStyle: { fontFamily: fonts.bold },
        headerShadowVisible: false,
        tabBarStyle: { backgroundColor: colors.screen, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontFamily: fonts.medium },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', headerShown: false, tabBarIcon: icon('home') }} />
      <Tabs.Screen name="search" options={{ title: 'Search', headerShown: false, tabBarIcon: icon('search') }} />
      <Tabs.Screen name="downloads" options={{ title: 'Downloads', tabBarIcon: icon('download') }} />
      <Tabs.Screen name="extensions" options={{ title: 'Extensions', tabBarIcon: icon('extension') }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: icon('settings') }} />
    </Tabs>
  );
}
