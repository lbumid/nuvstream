import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Tabs } from 'expo-router';

import { ProfileHeaderButton } from '@/components/ProfileButton';
import { fonts, useColors } from '@/theme';

const icon =
  (name: keyof typeof MaterialIcons.glyphMap) =>
  ({ color }: { color: unknown }) => <MaterialIcons name={name} size={24} color={color as string} />;

export default function TabsLayout() {
  const colors = useColors();
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.screen },
        headerTintColor: colors.foreground,
        headerTitleStyle: { fontFamily: fonts.bold },
        headerShadowVisible: false,
        headerRight: () => <ProfileHeaderButton />,
        tabBarStyle: { backgroundColor: colors.screen, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontFamily: fonts.medium },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('home') }} />
      <Tabs.Screen name="downloads" options={{ title: 'Downloads', tabBarIcon: icon('download') }} />
      <Tabs.Screen name="extensions" options={{ title: 'Extensions', tabBarIcon: icon('extension') }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: icon('settings') }} />
    </Tabs>
  );
}
