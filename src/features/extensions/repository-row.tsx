import { Pressable, Text, View } from 'react-native';

import type { RepositoryRecord } from '@/shared/services/plugins/types';
import { Button, Notice } from '@/shared/ui/controls';

type Props = {
  repo: RepositoryRecord;
  /** Plugins it lists. */
  count: number;
  /** How many of them can still be installed. */
  missing: number;
  busy: boolean;
  onOpen: () => void;
  onInstallAll: () => void;
  onRefresh: () => void;
  onRemove: () => void;
};

export function RepositoryRow({ repo, count, missing, busy, onOpen, onInstallAll, onRefresh, onRemove }: Props) {
  return (
    <View className="gap-2 rounded-2xl border border-border p-3">
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Open ${repo.name}`} className="active:opacity-60">
        <Text className="text-base font-t3-bold text-foreground">{repo.name}</Text>
      </Pressable>
      <Text className="font-t3-regular text-xs text-foreground-muted" numberOfLines={2}>
        {`${repo.origin === 'nuvio' ? 'Nuvio' : 'CloudStream'} · ${count} plugins · ${repo.url}`}
      </Text>
      {repo.lastError ? <Notice text={repo.lastError} /> : null}
      {repo.skipped.length > 0 ? (
        <Text className="font-t3-regular text-xs text-foreground-muted">
          {[
            `Skipped ${repo.skipped.length}`,
            ...repo.skipped.slice(0, 3).map((s) => `${s.name}: ${s.reason}`),
            ...(repo.skipped.length > 3 ? ['…'] : []),
          ].join('\n')}
        </Text>
      ) : null}
      <View className="flex-row flex-wrap gap-2">
        {missing > 0 ? <Button label={`Install all (${missing})`} disabled={busy} onPress={onInstallAll} /> : null}
        <Button label="Refresh" variant="secondary" disabled={busy} onPress={onRefresh} />
        <Button label="Remove" variant="plain" disabled={busy} onPress={onRemove} />
      </View>
    </View>
  );
}
