const SENSITIVE_HEADER_NAMES = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'api-key',
  'x-auth-token',
  'x-access-token',
]);

const URL_REGEX = /https?:\/\/[^\s"'<>]+/gi;

/** Strips query strings and fragments from any HTTP(S) URL inside a string (SEC-5). */
export function redactUrl(rawUrl: string): string {
  const idxQuery = rawUrl.indexOf('?');
  const idxHash = rawUrl.indexOf('#');
  let cut = rawUrl.length;
  if (idxQuery !== -1 && idxQuery < cut) cut = idxQuery;
  if (idxHash !== -1 && idxHash < cut) cut = idxHash;
  return cut < rawUrl.length ? `${rawUrl.slice(0, cut)}?[redacted]` : rawUrl;
}

/** Redacts sensitive HTTP header values while preserving non-sensitive header names/values. */
export function redactHeaders(
  headers: Record<string, string>,
  knownSecrets: readonly string[] = [],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (SENSITIVE_HEADER_NAMES.has(key.toLowerCase())) {
      out[key] = '[redacted]';
    } else {
      out[key] = redactSecrets(value, knownSecrets);
    }
  }
  return out;
}

const hiddenAddresses = new Set<string>();

/** Keeps an add-on's address, whose path can hold keys, out of logs and reports. */
export function hideAddress(manifestUrl: string): void {
  const base = manifestUrl.split('?')[0]!.replace(/\/manifest\.json$/i, '');
  // An address that is only a host has nothing to hide.
  if (/^[a-z]+:\/\/[^/]+\/./i.test(base)) hiddenAddresses.add(base);
}

/** For addresses that would be saved, such as a poster served by the add-on itself. */
export const holdsHiddenAddress = (url: string) => [...hiddenAddresses].some((address) => url.includes(address));

/** Removes URL queries, bearer tokens, cookie/auth assignments, and known secrets from logs. */
export function redactSecrets(input: string, knownSecrets: readonly string[] = []): string {
  let out = input.replace(URL_REGEX, (match) => redactUrl(match));
  out = out.replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1[redacted]');
  out = out.replace(
    /((?:authorization|cookie|set-cookie|api[_-]?key|access[_-]?token|token)\s*[:=]\s*)([^\s,;]+)/gi,
    '$1[redacted]',
  );
  for (const address of hiddenAddresses) out = out.split(address).join('[add-on address]');
  for (const secret of knownSecrets) {
    if (!secret || secret.length < 4) continue;
    out = out.split(secret).join('[redacted]');
  }
  return out;
}
