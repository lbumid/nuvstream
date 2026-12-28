import type { ImageSource } from 'expo-image';

/** One line per entry of CHARACTER_AVATARS; a test compares the two. */
export const AVATAR_IMAGES: Readonly<Record<string, ImageSource | number>> = {
  kovi: require('../../../assets/avatars/kovi.webp'),
  noor: require('../../../assets/avatars/noor.webp'),
  ilo: require('../../../assets/avatars/ilo.webp'),
  oren: require('../../../assets/avatars/oren.webp'),
  maku: require('../../../assets/avatars/maku.webp'),
  yara: require('../../../assets/avatars/yara.webp'),
  kofi: require('../../../assets/avatars/kofi.webp'),
  linh: require('../../../assets/avatars/linh.webp'),
  arlo: require('../../../assets/avatars/arlo.webp'),
  zuri: require('../../../assets/avatars/zuri.webp'),
  mateo: require('../../../assets/avatars/mateo.webp'),
};
