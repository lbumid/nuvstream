import { Button, Host, List } from '@expo/ui';
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { CheckRow } from '@/components/CheckRow';
import { Screen } from '@/components/Screen';
import { useChecks } from '@/features/phase0/useChecks';

export default function HomeScreen() {
  const { names, results } = useChecks();

  return (
    <Screen title="Phase 0 Diagnostics">
      <View className="flex-row items-center justify-between border-b border-slate-200 px-4 py-3">
        <Text className="text-sm font-medium text-slate-600">Phase 0 checks</Text>
        <Host matchContents>
          <Button label="Plugins" variant="outlined" onPress={() => router.push('/plugins')} />
        </Host>
      </View>
      <Host style={{ flex: 1 }}>
        <List>
          {names.map((name) => (
            <CheckRow key={name} name={name} result={results[name]} />
          ))}
        </List>
      </Host>
    </Screen>
  );
}
