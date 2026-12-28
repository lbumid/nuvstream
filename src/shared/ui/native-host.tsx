import { Host } from '@expo/ui/jetpack-compose';
import type { ComponentProps } from 'react';

import { useAppTheme } from '@/shared/theme/index';

/** A Compose host that follows the app's theme rather than the system's. */
export function NativeHost(props: Omit<ComponentProps<typeof Host>, 'colorScheme'>) {
  return <Host {...props} colorScheme={useAppTheme().appearance} />;
}
