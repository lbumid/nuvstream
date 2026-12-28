import { QueryClient } from '@tanstack/react-query';

/** In memory only. Cleared when the TMDB key changes. */
export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 5 * 60 * 1000, retry: 1 } } });
