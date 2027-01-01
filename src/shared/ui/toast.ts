import { Platform, ToastAndroid } from 'react-native';

import { showAlert } from '@/shared/ui/alert-dialog';

/** A short message that shows above everything, including bottom sheets. */
export function toast(text: string): void {
  if (Platform.OS === 'android') ToastAndroid.show(text, ToastAndroid.SHORT);
  else showAlert('Notice', text);
}
