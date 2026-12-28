import { View } from 'react-native';

import { UpdatesSection } from '@/shared/ui/app-update';
import { ListSection, SettingsPage } from '@/shared/ui/list';
import { Screen } from '@/shared/ui/screen';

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
