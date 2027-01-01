import { useCSSVariable } from 'uniwind';
import { create } from 'zustand';

import { InfoDialog } from '@/shared/ui/dialogs';
import { CircleAlertIcon, type Icon, Trash2Icon } from '@/shared/ui/icons';

export type AlertButton = {
  text?: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
};

export type AlertOptions = {
  icon?: Icon;
  iconColor?: string;
  cancelable?: boolean;
};

type QueuedAlert = {
  id: number;
  title: string;
  message?: string;
  buttons?: AlertButton[];
  options?: AlertOptions;
};

let nextId = 1;

const useAlertStore = create<{ queue: QueuedAlert[] }>(() => ({ queue: [] }));

/** Shows a centered theme-aware alert modal matching the app's InfoDialog layout. */
export function showAlert(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions): void {
  const entry: QueuedAlert = { id: nextId++, title, message, buttons, options };
  useAlertStore.setState((state) => ({ queue: [...state.queue, entry] }));
}

function popAlert(id: number) {
  useAlertStore.setState((state) => ({ queue: state.queue.filter((item) => item.id !== id) }));
}

/** Mounted once at the root so hooks, stores, and screens can all trigger themed alerts. */
export function AlertHost() {
  const current = useAlertStore((state) => state.queue[0] ?? null);
  const dangerColor = useCSSVariable('--color-danger-foreground') as string | undefined;

  if (!current) return null;

  const { id, title, message, buttons, options } = current;
  const list = buttons && buttons.length > 0 ? buttons : [{ text: 'Got it', style: 'default' as const }];

  let cancelButton: AlertButton | undefined;
  let confirmButton: AlertButton;

  if (list.length === 1) {
    confirmButton = list[0]!;
  } else {
    const cancelIndex = list.findIndex((b) => b.style === 'cancel');
    if (cancelIndex >= 0) {
      cancelButton = list[cancelIndex];
      confirmButton = list.find((b, i) => i !== cancelIndex && b.style === 'destructive') ?? list.find((_, i) => i !== cancelIndex) ?? list[0]!;
    } else {
      cancelButton = list[0];
      confirmButton = list[1]!;
    }
  }

  const isDestructive = confirmButton.style === 'destructive';
  const BadgeIcon = options?.icon ?? (isDestructive ? Trash2Icon : CircleAlertIcon);
  const iconColor = options?.iconColor ?? (isDestructive ? dangerColor : undefined);
  const paragraphs = (message ?? '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const run = (button?: AlertButton) => {
    popAlert(id);
    button?.onPress?.();
  };

  const handleClose = () => {
    if (options?.cancelable === false) return;
    run(cancelButton);
  };

  return (
    <InfoDialog
      visible
      title={title}
      icon={BadgeIcon}
      iconColor={iconColor}
      paragraphs={paragraphs}
      cancelAction={
        cancelButton
          ? {
              label: cancelButton.text ?? 'Cancel',
              tone: 'default',
              onPress: () => run(cancelButton),
            }
          : undefined
      }
      confirmAction={{
        label: confirmButton.text ?? 'OK',
        tone: isDestructive ? 'danger' : 'primary',
        onPress: () => run(confirmButton),
      }}
      onClose={handleClose}
    />
  );
}
