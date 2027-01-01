import ky from 'ky';

import { type HttpFetcher, PluginManagerError, normalizeUrl } from './types.ts';

/**
 * ky-backed HTTP client with streaming size enforcement and structured errors.
 */
export function createKyHttpFetcher(options?: { timeoutMs?: number; retry?: number }): HttpFetcher {
  const client = ky.create({
    timeout: options?.timeoutMs ?? 30_000,
    retry: options?.retry ?? 1,
    throwHttpErrors: false,
  });

  return {
    async resolveRedirect(url: string): Promise<string> {
      const normalized = normalizeUrl(url);
      let response: Response;
      try {
        // React Native's fetch cannot stop at a redirect, so follow it and read where it ended.
        response = await client.get(normalized);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        throw new PluginManagerError('NETWORK_ERROR', `Failed to fetch ${normalized}: ${message}`, true);
      }
      void response.body?.cancel().catch(() => undefined);
      const failed = response.status >= 500 || response.status === 429;
      if (failed && new URL(response.url).host === new URL(normalized).host) {
        throw new PluginManagerError('HTTP_ERROR', `HTTP ${response.status} fetching ${normalized}`, true);
      }
      return response.url;
    },

    async fetchBytes(url: string, maxBytes: number): Promise<Uint8Array> {
      const normalized = normalizeUrl(url);
      let response: Response;
      try {
        response = await client.get(normalized);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        throw new PluginManagerError('NETWORK_ERROR', `Failed to fetch ${normalized}: ${message}`, true);
      }

      if (!response.ok) {
        const retryable = response.status >= 500 || response.status === 429;
        throw new PluginManagerError(
          'HTTP_ERROR',
          `HTTP ${response.status} fetching ${normalized}`,
          retryable,
        );
      }

      const contentLengthHeader = response.headers.get('content-length');
      if (contentLengthHeader) {
        const declared = Number(contentLengthHeader);
        if (Number.isFinite(declared) && declared > maxBytes) {
          throw new PluginManagerError(
            'RESPONSE_TOO_LARGE',
            `Response exceeds max size of ${maxBytes} bytes`,
          );
        }
      }

      if (response.body && typeof response.body.getReader === 'function') {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let total = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!value) continue;
            total += value.byteLength;
            if (total > maxBytes) {
              await reader.cancel();
              throw new PluginManagerError(
                'RESPONSE_TOO_LARGE',
                `Response exceeds max size of ${maxBytes} bytes`,
              );
            }
            chunks.push(value);
          }
        } finally {
          reader.releaseLock();
        }
        const merged = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
          merged.set(chunk, offset);
          offset += chunk.byteLength;
        }
        return merged;
      }

      const buffer = new Uint8Array(await response.arrayBuffer());
      if (buffer.byteLength > maxBytes) {
        throw new PluginManagerError(
          'RESPONSE_TOO_LARGE',
          `Response exceeds max size of ${maxBytes} bytes`,
        );
      }
      return buffer;
    },
  };
}
