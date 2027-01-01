
import { useColors } from '@/shared/theme/index';
import { type Icon } from '@/shared/ui/icons';
import { Pressable } from '@/shared/ui/pressable';

/** A round icon button inside a settings row. */
export function IconAction(props: { icon: Icon; label: string; disabled?: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={() => props.onPress()}
      disabled={props.disabled}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      className={`size-11 items-center justify-center rounded-full active:bg-subtle-strong ${props.disabled ? 'opacity-35' : ''}`}
    >
      <props.icon size={20} color={colors.foreground} />
    </Pressable>
  );
}
