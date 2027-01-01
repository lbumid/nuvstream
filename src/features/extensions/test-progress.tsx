import { Text, View } from 'react-native';

import type { BatchCounts, BatchReport } from '@/shared/services/providers/test-store';

/** A running provider test: how far it has got, and what has passed and failed so far. */
export function TestProgress({ done, total, passed, failed }: BatchCounts) {
  const ratio = total > 0 ? Math.min(1, done / total) : 0;
  return (
    <View className="gap-1.5">
      <View className="h-2 overflow-hidden rounded-full bg-foreground/10">
        <View className="h-full rounded-full bg-primary" style={{ width: `${ratio * 100}%` }} />
      </View>
      <Text className="font-t3-regular text-sm text-foreground-muted">
        {`Testing ${done} of ${total} · ${passed} passed · ${failed} failed`}
      </Text>
    </View>
  );
}

/** What the last test run came to. */
export function TestReport({ report }: { report: BatchReport }) {
  const { done, total, passed, failed, stopped } = report;
  const head = stopped ? `Stopped after ${done} of ${total}` : `Tested ${total}`;
  return (
    <Text className="font-t3-medium text-sm text-foreground">
      {`${head} · ${passed} passed · ${failed} failed`}
    </Text>
  );
}
