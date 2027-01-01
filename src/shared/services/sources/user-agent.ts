/** Sent when a source states no User-Agent. The MPV player has the same string (`MpvPlayer.kt`). */
export const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

/**
 * Adds the default User-Agent, keeping one the source supplies. The source's is renamed to
 * `User-Agent`, because the ExoPlayer side reads that exact name.
 */
export function withDefaultUserAgent(headers: Record<string, string>): Record<string, string> {
  const own = Object.keys(headers).find((key) => key.toLowerCase() === 'user-agent');
  if (own === undefined) return { ...headers, 'User-Agent': DEFAULT_USER_AGENT };
  const { [own]: value, ...rest } = headers;
  return { ...rest, 'User-Agent': value! };
}
