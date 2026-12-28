import { View } from 'react-native';

import { UpdatesSection } from '@/components/AppUpdate';
import { ListSection, SettingsPage } from '@/components/list';
import { Screen } from '@/components/Screen';

export default function UpdatesScreen() {
  return (
    <Screen title="App updates">
      <SettingsPage>
        <ListSection>
          <View className="p-4">
            <UpdatesSection />
          </View>
        </ListSection>
      </SettingsPage>
    </Screen>
  );
}
