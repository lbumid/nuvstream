import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { chapterAt, readChapters } from '../chapters.ts';
import { parentalWarnings } from '../parental-guide.ts';

/** An EBML element with a one-byte size, enough for these small fixtures. */
function element(id: number[], ...content: number[][]): number[] {
  const data = content.flat();
  assert.ok(data.length < 127);
  return [...id, 0x80 | data.length, ...data];
}
const number = (value: number) => [...new Uint8Array(new BigUint64Array([BigInt(value)]).buffer)].reverse();
const atom = (seconds: number, title: string) =>
  element([0xb6], element([0x91], number(seconds * 1e9)), element([0x80], element([0x85], [...Buffer.from(title)])));

const chapters = element([0x10, 0x43, 0xa7, 0x70], element([0x45, 0xb9], atom(0, 'Intro'), atom(90, '')));
const ebml = element([0x1a, 0x45, 0xdf, 0xa3]);
const reader = (bytes: number[]) => async (offset: number, length: number) => new Uint8Array(bytes.slice(offset, offset + length));
const segment = [0x18, 0x53, 0x80, 0x67, 0xff];

describe('matroska chapters', () => {
  it('reads chapters that come before the video data', async () => {
    const found = await readChapters(reader([...ebml, ...segment, ...chapters]));
    assert.deepEqual(found, [
      { start: 0, title: 'Intro' },
      { start: 90, title: 'Chapter 2' },
    ]);
    assert.deepEqual([chapterAt(found, 89), chapterAt(found, 90)], [0, 1]);
  });

  it('follows the index to chapters stored after the video data', async () => {
    const cluster = element([0x1f, 0x43, 0xb6, 0x75], [0, 0, 0]);
    const seekHead = (position: number) =>
      element([0x11, 0x4d, 0x9b, 0x74], element([0x4d, 0xbb], element([0x53, 0xab], [0x10, 0x43, 0xa7, 0x70]), element([0x53, 0xac], [position])));
    const at = seekHead(0).length + cluster.length;
    const found = await readChapters(reader([...ebml, ...segment, ...seekHead(at), ...cluster, ...chapters]));
    assert.equal(found.length, 2);
  });

  it('ignores files that are not Matroska', async () => {
    assert.deepEqual(await readChapters(reader([...Buffer.from('#EXTM3U\n')])), []);
  });
});

describe('parental guide', () => {
  it('keeps the most voted level, worst first, and drops "none" winners', () => {
    const votes = (none: number, mild: number, severe: number) => [
      { severityLevel: 'none', voteCount: none },
      { severityLevel: 'mild', voteCount: mild },
      { severityLevel: 'severe', voteCount: severe },
    ];
    assert.deepEqual(
      parentalWarnings({
        parentsGuide: [
          { category: 'ALCOHOL_DRUGS', severityBreakdowns: votes(1, 9, 2) },
          { category: 'PROFANITY', severityBreakdowns: votes(1, 2, 9) },
          { category: 'VIOLENCE', severityBreakdowns: votes(9, 2, 1) },
        ],
      }),
      [
        { label: 'Profanity', severity: 'severe' },
        { label: 'Alcohol and drugs', severity: 'mild' },
      ],
    );
  });
});
