// The navigation tabs page of the T3 Code mobile app (MIT; see src/shared/theme/T3CODE-LICENSE).
import { Pressable, Text, View } from 'react-native';

import { ArrowDownIcon, ArrowUpIcon, EyeIcon, EyeOffIcon, type Icon } from '@/shared/ui/icons';
import { ListSection, SettingsPage } from '@/shared/ui/list';
import { Screen } from '@/shared/ui/screen';
import { Button } from '@/shared/ui/controls';
import { DEFAULT_HIDDEN_TABS, HIDEABLE_TABS, type TabName, TABS, useAppTheme, useColors } from '@/shared/theme/index';

const LABELS: Record<TabName, string> = {
  index: 'Home',
  search: 'Search',
  lists: 'Collections',
  extensions: 'Extensions',
};

function Action(props: { icon: Icon; label: string; disabled?: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={props.onPress}
      disabled={props.disabled}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      className={`size-11 items-center justify-center rounded-full active:bg-subtle-strong ${props.disabled ? 'opacity-35' : ''}`}
    >
      <props.icon size={20} color={colors.foreground} />
    </Pressable>
  );
}

export default function NavigationScreen() {
  const { tabOrder, hiddenTabs, setTabs } = useAppTheme();

  const move = (from: number, to: number) => {
    const next = [...tabOrder];
    next.splice(to, 0, ...next.splice(from, 1));
    setTabs({ tabOrder: next });
  };

  return (
    <Screen title="Navigation tabs">
      <SettingsPage>
        <ListSection title="Tab order" footer="Hidden tabs appear at the top of Settings. Settings always stays last.">
          {tabOrder.map((tab, index) => {
            const hidden = hiddenTabs.includes(tab);
            return (
              <View key={tab} className="min-h-14 flex-row items-center px-4 py-2">
                <View className="flex-1">
                  <Text className="font-t3-regular text-base text-foreground">{LABELS[tab]}</Text>
                  {hidden ? <Text className="font-t3-regular text-xs text-foreground-muted">Hidden</Text> : null}
                </View>
                {HIDEABLE_TABS.includes(tab) ? (
                  <Action
                    icon={hidden ? EyeOffIcon : EyeIcon}
                    label={`${hidden ? 'Show' : 'Hide'} ${LABELS[tab]}`}
                    onPress={() =>
                      setTabs({ hiddenTabs: hidden ? hiddenTabs.filter((t) => t !== tab) : [...hiddenTabs, tab] })
                    }
                  />
                ) : null}
                <Action icon={ArrowUpIcon} label={`Move ${LABELS[tab]} up`} disabled={index === 0} onPress={() => move(index, index - 1)} />
                <Action
                  icon={ArrowDownIcon}
                  label={`Move ${LABELS[tab]} down`}
                  disabled={index === tabOrder.length - 1}
                  onPress={() => move(index, index + 1)}
                />
              </View>
            );
          })}
        </ListSection>
        <Button label="Reset tabs" variant="plain" onPress={() => setTabs({ tabOrder: [...TABS], hiddenTabs: [...DEFAULT_HIDDEN_TABS] })} />
      </SettingsPage>
    </Screen>
  );
}
