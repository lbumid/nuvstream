/** Messages the app wrote itself for streams it cannot download, which are already readable. */
const OWN_MESSAGE = /cannot be downloaded\.$|^(The (server did not return|HLS playlist|DASH manifest)|Unsupported DASH)/;

const NO_CONNECTION =
  /network|unable to resolve host|failed to connect|connection|timeout|timed out|ECONN|unexpected end of stream|stream was reset/i;

/**
 * What a user is told about a failed download. The record keeps the original error, because the
 * manager reads the status code in it.
 */
export function downloadErrorText(error: string): string {
  // Fetching a playlist says "HTTP 403"; the native downloader says "response has status: 403".
  const status = Number(/(?:\bHTTP|response has status:) (\d{3})\b/.exec(error)?.[1] ?? 0);
  if (status === 401 || status === 403) return 'The source refused the download.';
  if (status === 404 || status === 410) return 'The link has expired.';
  if (status >= 500) return "The source's server is having trouble.";
  if (status === 429) return 'The source is getting too many requests. Try again later.';
  if (status) return `The source returned an error (${status}).`;
  if (/ENOSPC|storage space|no space left/i.test(error)) return 'Not enough free storage space.';
  if (OWN_MESSAGE.test(error)) return error;
  if (NO_CONNECTION.test(error)) return 'The connection failed. Check your internet and try again.';
  return 'The download failed.';
}

/** The notice shown when a download moves to another provider by itself. */
export function providerSwitchText(title: string, from: string, to: string): string {
  return `${from} did not work. Downloading ${title} from ${to}.`;
}
