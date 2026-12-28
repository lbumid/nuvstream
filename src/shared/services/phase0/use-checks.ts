import { useEffect, useState } from 'react';

import { errorMessage } from '@/shared/utils/error-message';

import { checks } from './checks';

export type CheckResult = { ok: boolean; value: unknown };

/** Runs every check once and reports each result as soon as it finishes. */
export function useChecks() {
  const [results, setResults] = useState<Record<string, CheckResult>>({});

  useEffect(() => {
    for (const [name, run] of Object.entries(checks)) {
      run()
        .then((value) => ({ ok: true, value }))
        .catch((error: unknown) => ({ ok: false, value: errorMessage(error) }))
        .then((result) => {
          console.log(`NUVPROBE ${JSON.stringify({ name, ...result })}`);
          setResults((current) => ({ ...current, [name]: result }));
        });
    }
  }, []);

  return { names: Object.keys(checks), results };
}
