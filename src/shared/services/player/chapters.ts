/**
 * Chapters of a Matroska file, which the Android player skips. Ported from Nuvio's
 * MatroskaChapterParser. Only the parts of the file that are needed get read.
 */

export type Chapter = { start: number; title: string };

/** Reads up to `length` bytes at `offset`, or null when the file cannot be read in parts. */
export type ReadRange = (offset: number, length: number) => Promise<Uint8Array | null>;

const ID = {
  ebml: 0x1a45dfa3,
  segment: 0x18538067,
  seekHead: 0x114d9b74,
  seek: 0x4dbb,
  seekId: 0x53ab,
  seekPosition: 0x53ac,
  cluster: 0x1f43b675,
  chapters: 0x1043a770,
  edition: 0x45b9,
  editionHidden: 0x45bd,
  editionDefault: 0x45db,
  atom: 0xb6,
  timeStart: 0x91,
  atomHidden: 0x98,
  atomEnabled: 0x4598,
  display: 0x80,
  text: 0x85,
};

const HEAD_BYTES = 64 * 1024;
const MAX_CHAPTERS_BYTES = 1024 * 1024;

type Element = { id: number; offset: number; dataOffset: number; end: number | null };

/** A variable-length integer's size is given by the leading zeros of its first byte. */
function lengthOf(first: number): number {
  return first === 0 ? 0 : Math.clz32(first) - 23;
}

function readElement(bytes: Uint8Array, offset: number): Element | null {
  const idLength = lengthOf(bytes[offset] ?? 0);
  if (idLength === 0 || idLength > 4) return null;
  const sizeStart = offset + idLength;
  const sizeLength = lengthOf(bytes[sizeStart] ?? 0);
  if (sizeLength === 0 || sizeStart + sizeLength > bytes.length) return null;
  let id = 0;
  for (let i = 0; i < idLength; i++) id = id * 256 + bytes[offset + i];
  let size = bytes[sizeStart] & (0xff >> sizeLength);
  for (let i = 1; i < sizeLength; i++) size = size * 256 + bytes[sizeStart + i];
  const unknown = size === 2 ** (7 * sizeLength) - 1;
  const dataOffset = sizeStart + sizeLength;
  return { id, offset, dataOffset, end: unknown ? null : dataOffset + size };
}

function children(bytes: Uint8Array, parent: Element, id: number): Element[] {
  const end = Math.min(parent.end ?? 0, bytes.length);
  const found: Element[] = [];
  let position = parent.dataOffset;
  while (position < end) {
    const child = readElement(bytes, position);
    if (!child || child.end === null || child.end > end || child.end <= position) break;
    if (child.id === id) found.push(child);
    position = child.end;
  }
  return found;
}

function unsigned(bytes: Uint8Array, parent: Element, id: number): number | null {
  const element = children(bytes, parent, id)[0];
  if (!element) return null;
  let value = 0;
  for (let i = element.dataOffset; i < element.end!; i++) value = value * 256 + bytes[i];
  return value;
}

/** The chapters of the default edition, from a whole Chapters element. */
export function parseChapters(bytes: Uint8Array): Chapter[] {
  const root = readElement(bytes, 0);
  if (!root || root.id !== ID.chapters) return [];
  const shown = children(bytes, root, ID.edition).filter((edition) => !unsigned(bytes, edition, ID.editionHidden));
  const edition = shown.find((e) => unsigned(bytes, e, ID.editionDefault)) ?? shown[0];
  if (!edition) return [];
  const chapters: Chapter[] = [];
  for (const atom of children(bytes, edition, ID.atom)) {
    const start = unsigned(bytes, atom, ID.timeStart);
    if (start === null || unsigned(bytes, atom, ID.atomHidden) || unsigned(bytes, atom, ID.atomEnabled) === 0) continue;
    const display = children(bytes, atom, ID.display)[0];
    const text = display ? children(bytes, display, ID.text)[0] : undefined;
    const title = text ? new TextDecoder().decode(bytes.subarray(text.dataOffset, text.end!)).replace(/\0+$/, '').trim() : '';
    // Times are in nanoseconds.
    chapters.push({ start: start / 1_000_000_000, title });
  }
  chapters.sort((a, b) => a.start - b.start);
  // A lone chapter has nothing to skip to.
  if (chapters.length < 2) return [];
  return chapters.map((chapter, i) => ({ ...chapter, title: chapter.title || `Chapter ${i + 1}` }));
}

/** Finds the Chapters element, directly or through the SeekHead index, and parses it. */
export async function readChapters(read: ReadRange): Promise<Chapter[]> {
  const head = await read(0, HEAD_BYTES);
  if (!head || readElement(head, 0)?.id !== ID.ebml) return [];

  let position = 0;
  let segment: Element | null = null;
  for (let i = 0; i < 8 && !segment; i++) {
    const element = readElement(head, position);
    if (!element) return [];
    if (element.id === ID.segment) segment = element;
    else if (element.end === null) return [];
    else position = element.end;
  }
  if (!segment) return [];

  let chaptersAt: number | null = null;
  let seekHead: Element | null = null;
  for (position = segment.dataOffset; chaptersAt === null; ) {
    const element = readElement(head, position);
    if (!element || element.id === ID.cluster) break;
    if (element.id === ID.chapters) chaptersAt = position;
    if (element.id === ID.seekHead) seekHead ??= element;
    if (element.end === null) break;
    position = element.end;
  }

  if (chaptersAt === null && seekHead) {
    for (const seek of children(head, seekHead, ID.seek)) {
      const at = unsigned(head, seek, ID.seekPosition);
      if (unsigned(head, seek, ID.seekId) === ID.chapters && at !== null) chaptersAt = segment.dataOffset + at;
    }
  }
  if (chaptersAt === null) return [];

  const header = await read(chaptersAt, 16);
  const element = header ? readElement(header, 0) : null;
  if (!element || element.id !== ID.chapters || element.end === null || element.end > MAX_CHAPTERS_BYTES) return [];
  const whole = await read(chaptersAt, element.end);
  return whole ? parseChapters(whole) : [];
}

/** Index of the chapter playing at `position`, or -1 before the first one. */
export function chapterAt(chapters: Chapter[], position: number): number {
  return chapters.filter((chapter) => chapter.start <= position).length - 1;
}
