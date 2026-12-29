import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/shared/ui/screen';
import { ThemedSwitch } from '@/shared/ui/themed-switch';
import { Button, Chip, Input, Notice } from '@/shared/ui/controls';
import { useColors } from '@/shared/theme/index';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { getNuvioSettingFields, type PluginSettingField } from '@/shared/services/sources/platform';
import { getPluginSettings, savePluginSettings } from '@/shared/services/sources/plugin-settings';

export default function PluginSettingsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { pluginId } = useLocalSearchParams<{ pluginId: string }>();
  const [fields, setFields] = useState<PluginSettingField[] | null>(null);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      const manager = await getPluginManager();
      const plugin = manager.listInstalledPlugins().find((p) => p.id === pluginId);
      if (!plugin) throw new Error('This plugin is not installed.');
      setValues(getPluginSettings(manager.store, pluginId));
      setFields(await getNuvioSettingFields(plugin));
    };
    load().catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, [pluginId]);

  const set = (key: string, value: unknown) => setValues((old) => ({ ...old, [key]: value }));

  const save = async () => {
    savePluginSettings((await getPluginManager()).store, pluginId, values);
    router.back();
  };

  return (
    <Screen title="Plugin settings">
      {error ? (
        <View className="p-4">
          <Notice text={error} />
        </View>
      ) : !fields ? (
        <ActivityIndicator size="large" color={colors.primary} className="py-20" />
      ) : (
    <ScrollView className="flex-1" contentContainerStyle={{ padding: 16, paddingBottom: 16 + insets.bottom, gap: 16 }}>
      {fields.length === 0 ? <Text className="font-t3-regular text-foreground-muted">This plugin has no settings.</Text> : null}
      {fields.map((field, i) => {
        const key = field.key ?? '';
        const current = values[key] ?? field.defaultValue;
        return (
          <View key={`${i}:${key}`} className="gap-2">
            {field.label ? (
              <Text className={field.type === 'header' ? 'text-lg font-t3-bold text-foreground' : 'text-sm font-t3-bold text-foreground'}>
                {field.label}
              </Text>
            ) : null}
            {field.description ? <Text className="font-t3-regular text-xs text-foreground-muted">{field.description}</Text> : null}
            {field.type === 'text' ? (
              <Input
                value={String(current ?? '')}
                onChangeText={(value) => set(key, value)}
                placeholder={field.placeholder}
                accessibilityLabel={field.label}
              />
            ) : null}
            {field.type === 'toggle' ? (
              <View className="items-start">
                <ThemedSwitch value={Boolean(current)} onValueChange={(value) => set(key, value)} accessibilityLabel={field.label ?? key} />
              </View>
            ) : null}
            {field.type === 'select' ? (
              <View className="flex-row flex-wrap gap-2">
                {(field.options ?? []).map((o) => (
                  <Chip key={o.value} label={o.label} selected={current === o.value} onPress={() => set(key, o.value)} />
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
      {fields.length > 0 ? <Button label="Save" onPress={() => void save()} /> : null}
    </ScrollView>
      )}
    </Screen>
  );
}
