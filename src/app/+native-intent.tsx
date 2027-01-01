import { repositoryRedirect } from '@/shared/services/plugins/repository-link';

/** Rewrites links that open the app before the router reads them. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return repositoryRedirect(path, Date.now());
}
