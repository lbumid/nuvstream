import { SettingsPage } from '@/shared/ui/list';
import { P2pSection } from '@/app/(tabs)/_components/p2p-section';
import { Screen } from '@/shared/ui/screen';

export default function P2pScreen() {
  return (
    <Screen title="P2P streaming">
      <SettingsPage>
        <P2pSection />
      </SettingsPage>
    </Screen>
  );
}
