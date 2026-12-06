/**
 * `applyEdits` (Decisions 93, 106, 110): literal match first and the file's line breaks second; exactly `count` matches or nothing; `newText` in the line ending at the match; edits in order, each on the text the earlier ones left; no byte outside the replaced spans changed; and regions that map each changed stretch of the original to its replacement.
 */

import { describe, expect, it } from 'vitest';

import {
  applyEdits,
  type EditMismatch,
  type EditRegion,
  occurrences,
  recordReplacement,
} from './fileEditText.js';

/** One edit. */
type Edit = Parameters<typeof applyEdits>[1][number];

/** The mismatch an edit list throws. */
function mismatchOf(text: string, edits: Parameters<typeof applyEdits>[1]) {
  try {
    applyEdits(text, edits);
  } catch (error) {
    const { index, count, found, foundConverted, message } =
      error as EditMismatch;
    return { index, count, found, foundConverted, message };
  }
  return null;
}

/** Rebuild the edited text from the original and the regions. */
function rebuilt(original: string, edited: string, regions: EditRegion[]) {
  let out = '';
  let at = 0;
  for (const r of regions) {
    out += original.slice(at, r.origStart) + edited.slice(r.newStart, r.newEnd);
    at = r.origEnd;
  }
  return out + original.slice(at);
}

describe('occurrences', () => {
  it('finds matches left to right, never overlapping', () => {
    expect(occurrences('aaaa', 'aa')).toEqual([0, 2]);
    expect(occurrences('abcabc', 'bc')).toEqual([1, 4]);
    expect(occurrences('abc', 'x')).toEqual([]);
  });
});

describe('applyEdits matching', () => {
  it('replaces the one literal match', () => {
    const { text, regions } = applyEdits('one two three', [
      { oldText: 'two', newText: '2' },
    ]);
    expect(text).toBe('one 2 three');
    expect(regions).toEqual([
      { origStart: 4, origEnd: 7, newStart: 4, newEnd: 5 },
    ]);
  });

  it('replaces every match when count says how many', () => {
    expect(
      applyEdits('a-a-a', [{ oldText: 'a', newText: 'bb', count: 3 }]).text,
    ).toBe('bb-bb-bb');
  });

  it.each<[string, string, Edit, number]>([
    ['none', 'x y', { oldText: 'z', newText: 'q' }, 0],
    ['more than count', 'a a a', { oldText: 'a', newText: 'q' }, 3],
    ['fewer than count', 'a a', { oldText: 'a', newText: 'q', count: 3 }, 2],
  ])('fails with %s matches, naming the edit', (_n, text, edit, found) => {
    // After an edit that matches, so the failing one is edits[1].
    const mismatch = mismatchOf(`${text} #`, [
      { oldText: '#', newText: '!' },
      edit,
    ]);
    expect(mismatch).toMatchObject({
      index: 1,
      count: edit.count ?? 1,
      found,
    });
  });

  it('says how many matches it found, and that nothing was written', () => {
    expect(mismatchOf('a a a', [{ oldText: 'a', newText: 'b' }])).toMatchObject(
      {
        index: 0,
        count: 1,
        found: 3,
        foundConverted: undefined,
        message:
          'edits[0]: oldText matches 3 times, not once as count asks; nothing was written',
      },
    );
    expect(
      mismatchOf('x', [{ oldText: 'a', newText: 'b', count: 2 }])?.message,
    ).toBe(
      'edits[0]: oldText matches 0 times, not 2 times as count asks; nothing was written',
    );
  });

  it('is case-sensitive and takes no pattern syntax', () => {
    expect(mismatchOf('Abc', [{ oldText: 'abc', newText: 'x' }])?.found).toBe(
      0,
    );
    expect(applyEdits('a.c abc', [{ oldText: 'a.c', newText: 'x' }]).text).toBe(
      'x abc',
    );
    expect(applyEdits('$1 $&', [{ oldText: '$1', newText: '$&' }]).text).toBe(
      '$& $&',
    );
  });
});

describe('applyEdits line endings', () => {
  it('matches LF text against a CRLF file on the second pass, and writes CRLF', () => {
    const { text } = applyEdits('a\r\nb\r\nc\r\n', [
      { oldText: 'a\nb', newText: 'A\nB\nX' },
    ]);
    expect(text).toBe('A\r\nB\r\nX\r\nc\r\n');
  });

  it('prefers the literal match in a mixed file, and writes its line ending', () => {
    // The file's own break is CRLF (its first); the LF pair matches as sent.
    const { text } = applyEdits('h\r\na\nb\r\na\r\nb', [
      { oldText: 'a\nb', newText: 'p\nq' },
    ]);
    expect(text).toBe('h\r\np\nq\r\na\r\nb');
  });

  it('converts only when the literal text does not give count matches', () => {
    // As sent it matches once, converted once more: count 1 takes the literal.
    const file = 'x\r\ny\r\nx\ny';
    expect(applyEdits(file, [{ oldText: 'x\ny', newText: 'Z' }]).text).toBe(
      'x\r\ny\r\nZ',
    );
    expect(
      mismatchOf(file, [{ oldText: 'x\ny', newText: 'Z', count: 2 }]),
    ).toMatchObject({
      found: 1,
      foundConverted: 1,
      message:
        "edits[0]: oldText matches once (once with its line breaks as the file's own), not 2 times as count asks; nothing was written",
    });
  });

  it("gives a multi-line newText the file's ending when the match has none", () => {
    expect(
      applyEdits('a\r\nb', [{ oldText: 'b', newText: 'b\nc\nd' }]).text,
    ).toBe('a\r\nb\r\nc\r\nd');
    expect(
      applyEdits('one', [{ oldText: 'one', newText: 'a\r\nb' }]).text,
    ).toBe('a\nb');
  });

  it('keeps a lone CR file in CR', () => {
    expect(
      applyEdits('a\rb\rc', [{ oldText: 'b\nc', newText: 'B\nC' }]).text,
    ).toBe('a\rB\rC');
  });

  it('never changes a byte outside the replaced spans', () => {
    const file = '﻿a\r\nb\nc\rd  \r\n\r\ne';
    const { text, regions } = applyEdits(file, [
      { oldText: 'b', newText: 'B' },
      { oldText: 'd  ', newText: 'D' },
    ]);
    expect(text).toBe('﻿a\r\nB\nc\rD\r\n\r\ne');
    expect(rebuilt(file, text, regions)).toBe(text);
  });
});

describe('applyEdits order', () => {
  it('applies each edit to the text the earlier ones left', () => {
    const { text } = applyEdits('alpha', [
      { oldText: 'alpha', newText: 'beta beta' },
      { oldText: 'beta', newText: 'gamma', count: 2 },
    ]);
    expect(text).toBe('gamma gamma');
  });

  it('applies none when a later edit fails', () => {
    expect(
      mismatchOf('alpha', [
        { oldText: 'alpha', newText: 'beta' },
        { oldText: 'alpha', newText: 'x' },
      ]),
    ).toMatchObject({ index: 1, found: 0 });
  });

  it('keeps regions in order, mapped to the original, whatever the edit order', () => {
    const file = '0123456789';
    const { text, regions } = applyEdits(file, [
      { oldText: '78', newText: 'SEVEN-EIGHT' },
      { oldText: '12', newText: '' },
      { oldText: '45', newText: 'xy' },
    ]);
    expect(text).toBe('03xy6SEVEN-EIGHT9');
    expect(regions).toEqual([
      { origStart: 1, origEnd: 3, newStart: 1, newEnd: 1 },
      { origStart: 4, origEnd: 6, newStart: 2, newEnd: 4 },
      { origStart: 7, origEnd: 9, newStart: 5, newEnd: 16 },
    ]);
    expect(rebuilt(file, text, regions)).toBe(text);
  });

  it('joins an edit with the regions it overlaps or touches', () => {
    const file = 'aXbYc';
    const { text, regions } = applyEdits(file, [
      { oldText: 'X', newText: '11' },
      { oldText: 'Y', newText: '22' },
      // Spans both replacements and the unchanged `b` between them.
      { oldText: '1b2', newText: '-' },
    ]);
    expect(text).toBe('a1-2c');
    expect(regions).toEqual([
      { origStart: 1, origEnd: 4, newStart: 1, newEnd: 4 },
    ]);
    expect(rebuilt(file, text, regions)).toBe(text);
  });
});

describe('recordReplacement', () => {
  const region = (
    origStart: number,
    origEnd: number,
    newStart: number,
    newEnd: number,
  ): EditRegion => ({ origStart, origEnd, newStart, newEnd });

  it('shifts the regions after a replacement, not those before', () => {
    const regions = [region(0, 1, 0, 3), region(10, 11, 12, 13)];
    recordReplacement(regions, 6, 8, 5);
    expect(regions).toEqual([
      region(0, 1, 0, 3),
      region(4, 6, 6, 11),
      region(10, 11, 15, 16),
    ]);
  });

  it('extends a region a replacement starts before and ends inside', () => {
    const regions = [region(5, 6, 5, 9)];
    recordReplacement(regions, 3, 7, 1);
    expect(regions).toEqual([region(3, 6, 3, 6)]);
  });

  it('extends a region a replacement starts inside and ends after', () => {
    const regions = [region(5, 6, 5, 9)];
    recordReplacement(regions, 7, 12, 0);
    expect(regions).toEqual([region(5, 9, 5, 7)]);
  });

  it('survives random edit sequences: the regions always rebuild the text', () => {
    let seed = 7;
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    for (let round = 0; round < 200; round++) {
      const original = Array.from({ length: 40 }, (_v, i) =>
        String.fromCharCode(97 + ((i * 7 + round) % 26)),
      ).join('');
      let text = original;
      const regions: EditRegion[] = [];
      for (let step = 0; step < 6; step++) {
        const start = random(text.length + 1);
        const end = Math.min(text.length, start + random(5));
        const insert = '#'.repeat(random(4));
        recordReplacement(regions, start, end, insert.length);
        text = text.slice(0, start) + insert + text.slice(end);
      }
      expect(rebuilt(original, text, regions)).toBe(text);
      // In order, and never overlapping or touching in the edited text.
      const ordered = regions.every(
        (r, i) =>
          r.origStart <= r.origEnd &&
          r.newStart <= r.newEnd &&
          (i === 0 ||
            (r.origStart >= regions[i - 1].origEnd &&
              r.newStart > regions[i - 1].newEnd)),
      );
      expect(ordered).toBe(true);
    }
  });
});
