/** Add-on addresses. They can hold account keys, so screens and messages show the host only. */

/** The manifest address from what was pasted or opened, or null when it is not one. */
export function manifestUrlFrom(text: string): string | null {
  const typed = text.trim().replace(/^stremio:(\/\/)?/i, 'https://');
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(typed);
  try {
    const url = new URL(hasScheme ? typed : `https://${typed}`);
    if (!/^https?:$/.test(url.protocol) || (!hasScheme && !url.hostname.includes('.'))) return null;
    if (!url.pathname.endsWith('/manifest.json')) url.pathname = `${url.pathname.replace(/\/+$/, '')}/manifest.json`;
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

export function addonHost(url: string): string {
  try {
    return new URL(url).host || 'add-on';
  } catch {
    return 'add-on';
  }
}

/** Percent-encodes everything but unreserved characters, as Nuvio does. */
const encodeSegment = (value: string) =>
  encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export const extraSegment = (extras: [name: string, value: string | number][]) =>
  extras.map(([name, value]) => `${encodeSegment(name)}=${encodeSegment(String(value))}`).join('&');

/** `extra` is an already encoded path segment. */
export function resourceUrl(manifestUrl: string, resource: string, type: string, id: string, extra?: string): string {
  const cut = manifestUrl.indexOf('?');
  const path = cut < 0 ? manifestUrl : manifestUrl.slice(0, cut);
  const query = cut < 0 ? '' : manifestUrl.slice(cut);
  const base = path.replace(/\/manifest\.json$/, '');
  const tail = extra ? `${encodeSegment(id)}/${extra}` : encodeSegment(id);
  return `${base}/${resource}/${encodeSegment(type)}/${tail}.json${query === '?' ? '' : query}`;
}

/** A short, stable id for an add-on that does not give away its address. */
export function addonId(manifestUrl: string): string {
  // Two FNV-1a passes, so two addresses do not share an id by chance.
  const hash = (seed: number) => {
    let value = seed;
    for (let i = 0; i < manifestUrl.length; i++) value = Math.imul(value ^ manifestUrl.charCodeAt(i), 16777619);
    return (value >>> 0).toString(16).padStart(8, '0');
  };
  return `addon:${hash(0x811c9dc5)}${hash(0x01000193)}`;
}
