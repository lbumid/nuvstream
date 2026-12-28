import { SettingsPage } from '@/components/list';
import { P2pSection } from '@/components/P2pSection';
import { Screen } from '@/components/Screen';

export default function P2pScreen() {
  return (
    <Screen title="P2P streaming">
      <SettingsPage>
        <P2pSection />
      </SettingsPage>
    </Screen>
  );
}
