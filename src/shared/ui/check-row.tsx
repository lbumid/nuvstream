import { ListItem, Text } from '@expo/ui';

import type { CheckResult } from '@/shared/services/phase0/use-checks';

const STATUS_COLOR = {
  pass: '#15803d',
  fail: '#b91c1c',
  running: '#64748b',
} as const;

export function CheckRow({ name, result }: { name: string; result?: CheckResult }) {
  const status = !result ? 'running' : result.ok ? 'pass' : 'fail';
  const label = !result ? 'running' : result.ok ? 'PASS' : 'FAIL';
  const detail = result ? JSON.stringify(result.value) : 'Waiting for result…';

  return (
    <ListItem
      supportingText={detail}
      trailing={<Text textStyle={{ color: STATUS_COLOR[status], fontWeight: '600' }}>{label}</Text>}>
      {name}
    </ListItem>
  );
}
