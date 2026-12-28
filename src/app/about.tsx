import { Text, View } from 'react-native';

import { ListSection, SettingsPage } from '@/shared/ui/list';
import { Screen } from '@/shared/ui/screen';
import { DISCLAIMER, TMDB_NOTICE } from '@/shared/services/legal/disclaimer';

const T3_NOTICE = 'Theme, headers and settings design from T3 Code (MIT License, © 2026 T3 Tools Inc.).';

export default function AboutScreen() {
  return (
    <Screen title="About">
      <SettingsPage>
        <ListSection title="Disclaimer">
          <View className="gap-3 p-4">
            {[...DISCLAIMER, TMDB_NOTICE, T3_NOTICE].map((paragraph) => (
              <Text key={paragraph} className="font-t3-regular text-sm text-foreground-muted">
                {paragraph}
              </Text>
            ))}
          </View>
        </ListSection>
      </SettingsPage>
    </Screen>
  );
}
