import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { BackHandler } from 'react-native';

import { InfoDialog } from '@/shared/ui/dialogs';

/** Asks before Back on the home page leaves the app. */
export function ExitConfirm() {
  const [asking, setAsking] = useState(false);

  useFocusEffect(
    useCallback(() => {
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        setAsking(true);
        return true;
      });
      return () => back.remove();
    }, []),
  );

  const close = () => setAsking(false);
  return (
    <InfoDialog
      visible={asking}
      title="Exit app"
      paragraphs={['Do you want to exit the app?']}
      cancelAction={{ label: 'No', onPress: close }}
      confirmAction={{
        label: 'Yes',
        tone: 'primary',
        onPress: () => {
          close();
          BackHandler.exitApp();
        },
      }}
      onClose={close}
    />
  );
}
