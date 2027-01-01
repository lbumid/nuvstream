// The navigation tabs page of the T3 Code mobile app (MIT; see src/shared/theme/T3CODE-LICENSE).
import { Text, View } from 'react-native';

import { ArrowDownIcon, ArrowUpIcon, CheckIcon, EyeIcon, EyeOffIcon } from '@/shared/ui/icons';
import { ListSection, SettingsPage } from '@/shared/ui/list';
import { NavBarPreview } from '@/shared/ui/nav-bar-preview';
import { Screen } from '@/shared/ui/screen';
import { Button } from '@/shared/ui/controls';
import { IconAction } from '@/shared/ui/icon-action';
import { DEFAULT_HIDDEN_TABS, HIDEABLE_TABS, NAV_STYLES, type TabName, TABS, useAppTheme, useColors } from '@/shared/theme/index';
import { Pressable } from '@/shared/ui/pressable';

const LABELS: Record<TabName, string> = {
  index: 'Home',
  search: 'Search',
  lists: 'Collections',
  extensions: 'Extensions',
};

export default function NavigationScreen() {
  const { tabOrder, hiddenTabs, navStyle, setTabs } = useAppTheme();
  const colors = useColors();

  const move = (from: number, to: number) => {
    const next = [...tabOrder];
    next.splice(to, 0, ...next.splice(from, 1));
    setTabs({ tabOrder: next });
  };

  return (
    <Screen title="Navigation bar">
      <SettingsPage>
        <ListSection title="Style">
          <NavBarPreview />
          {NAV_STYLES.map(([id, label, description]) => (
            <Pressable
              key={id}
              onPress={() => setTabs({ navStyle: id })}
              accessibilityRole="radio"
              accessibilityState={{ checked: navStyle === id }}
              android_ripple={{ color: colors.subtleStrong }}
              className="min-h-18 flex-row items-center gap-3 px-4 py-3"
            >
              <View className="flex-1 gap-1">
                <Text className="font-t3-regular text-base text-foreground">{label}</Text>
                <Text className="font-t3-regular text-sm text-foreground-muted">{description}</Text>
              </View>
              <View className="size-5">{navStyle === id ? <CheckIcon size={20} color={colors.primary} /> : null}</View>
            </Pressable>
          ))}
        </ListSection>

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
                  <IconAction
                    icon={hidden ? EyeOffIcon : EyeIcon}
                    label={`${hidden ? 'Show' : 'Hide'} ${LABELS[tab]}`}
                    onPress={() =>
                      setTabs({ hiddenTabs: hidden ? hiddenTabs.filter((t) => t !== tab) : [...hiddenTabs, tab] })
                    }
                  />
                ) : null}
                <IconAction icon={ArrowUpIcon} label={`Move ${LABELS[tab]} up`} disabled={index === 0} onPress={() => move(index, index - 1)} />
                <IconAction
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
