import { PluginManagerError, normalizeUrl } from './types.ts';

export type RepositoryLink =
  /** Addresses to try, in order. */
  | { kind: 'addresses'; urls: string[] }
  /** A CloudStream short code: the shortener redirects to the repository. */
  | { kind: 'short-code'; url: string };

// CloudStream puts these in front of a repository address to make it open the app.
const WRAPPER = /^(?:cloudstreamrepo:(?:\/\/)?|(?:https?:\/\/)?cs\.repo\/?\?)/i;
const OPENS_APP = /^\s*(?:cloudstreamrepo:|stremio:|https?:\/\/cs\.repo(?![^/?#]))/i;
const GITHUB_PROJECT = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?(?:[?#].*)?$/i;
const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const SHORT_CODE = /^!?[a-z0-9_-][a-z0-9!_-]*$/i;

function invalidLink(): PluginManagerError {
  // Never repeats what was typed: links can hold keys.
  return new PluginManagerError('INVALID_URL', 'This is not a repository link or short code');
}

function unwrap(text: string): { link: string; wrapped: boolean } {
  let link = text.trim();
  let wrapped = false;
  while (WRAPPER.test(link)) {
    wrapped = true;
    link = link.replace(WRAPPER, '');
    if (/^https?%3a/i.test(link)) {
      try {
        link = decodeURIComponent(link);
      } catch {
        throw invalidLink();
      }
    }
  }
  // Android drops the colon of an address nested in another one.
  return { link: link.replace(/^(https?)\/\//i, '$1://'), wrapped };
}

export function splitLinks(text: string): string[] {
  const links = text.split(/\s+/).map((part) => part.replace(/^,+|,+$/g, ''));
  return [...new Set(links.filter(Boolean))];
}

export function readLink(text: string): RepositoryLink {
  const { link, wrapped } = unwrap(text);
  const project = GITHUB_PROJECT.exec(link);
  if (project) {
    const root = `https://raw.githubusercontent.com/${project[1]}/${project[2]}/HEAD`;
    return { kind: 'addresses', urls: [`${root}/manifest.json`, `${root}/repo.json`] };
  }

  const hasScheme = SCHEME.test(link);
  if (!wrapped && SHORT_CODE.test(link)) {
    const py = link.startsWith('!');
    return { kind: 'short-code', url: py ? `https://py.md/${link.slice(1)}` : `https://cutt.ly/${link}` };
  }

  let url: URL;
  try {
    url = new URL(normalizeUrl(hasScheme ? link : `https://${link}`));
  } catch {
    throw invalidLink();
  }
  if (!hasScheme && !wrapped && !url.hostname.includes('.')) throw invalidLink();

  const address = url.toString();
  if (/\.json$/i.test(url.pathname)) return { kind: 'addresses', urls: [address] };
  const withFile = (file: string) => {
    const next = new URL(address);
    next.pathname = `${next.pathname.replace(/\/+$/, '')}/${file}`;
    next.hash = '';
    return next.toString();
  };
  return { kind: 'addresses', urls: [address, withFile('manifest.json'), withFile('repo.json')] };
}

/** The addresses behind a short code, given where the shortener sent it. */
export function readShortCodeTarget(shortUrl: string, target: string): string[] {
  const host = (url: string) => new URL(url).hostname.replace(/^www\./, '');
  // The shortener sends unknown codes to its own home or "not found" page.
  const link = host(target) === host(shortUrl) ? null : readLink(target);
  if (link?.kind !== 'addresses') {
    throw new PluginManagerError('SHORT_CODE_NOT_FOUND', 'Short code not found');
  }
  return link.urls;
}

/** The file name and host of a link, for messages: the rest of it can hold keys. */
export function linkLabel(link: string): string {
  try {
    const { link: bare } = unwrap(link);
    const url = new URL(SCHEME.test(bare) ? bare : `https://${bare}`);
    const file = url.pathname.split('/').filter(Boolean).pop();
    return file ? `${file} (${url.host})` : url.host;
  } catch {
    return 'link';
  }
}

/** Replaces every address in a message with its label. */
export function shortenLinks(text: string): string {
  return text.replace(/[a-z][a-z0-9+.-]*:\/\/[^\s'"]+/gi, (match) => {
    const url = match.replace(/[:.,)]+$/, '');
    return linkLabel(url) + match.slice(url.length);
  });
}

/** Sends a link that opened the app to the extensions screen. Other paths pass through. */
export function repositoryRedirect(path: string, openedAt: number): string {
  try {
    if (!OPENS_APP.test(path)) return path;
    // Encoded twice, as the router decodes a parameter twice. The time makes the same link count again.
    return `/all-extensions?add=${encodeURIComponent(encodeURIComponent(path.trim()))}&at=${openedAt}`;
  } catch {
    return path;
  }
}
