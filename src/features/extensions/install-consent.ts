import { SHORT_DISCLAIMER } from '@/shared/services/legal/disclaimer';
import type { CatalogPlugin, RepositoryRecord } from '@/shared/services/plugins/types';
import { showAlert } from '@/shared/ui/alert-dialog';
import { ShieldPlusIcon } from '@/shared/ui/icons';

/** Said before third-party code is installed for the first time. */
export const codeWarning = (repos: RepositoryRecord[]) =>
  `Plugins from ${repos.map((r) => `"${r.name}"`).join(', ')} run inside the app and can read app data.\n\n${SHORT_DISCLAIMER}`;

/** Plugins are third-party code, so the first install from a repository asks first. */
export function askBeforeInstall(repos: RepositoryRecord[], plugins: CatalogPlugin[], install: () => void) {
  const unaccepted = repos.filter((r) => !r.consentAccepted && plugins.some((p) => p.repositoryUrl === r.url));
  if (unaccepted.length === 0) return install();
  showAlert(
    'Third-party code warning',
    codeWarning(unaccepted),
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Install', onPress: install },
    ],
    { icon: ShieldPlusIcon },
  );
}
