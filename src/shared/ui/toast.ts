import { Alert, Platform, ToastAndroid } from 'react-native';

/** A short message that shows above everything, including bottom sheets. */
export function toast(text: string): void {
  if (Platform.OS === 'android') ToastAndroid.show(text, ToastAndroid.SHORT);
  else Alert.alert(text);
}
