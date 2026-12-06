/**
 * `recordReplacements` (Decision 115): the regions of a text after an edit replaced spans of it, with spans merged into the regions they overlap or touch, positions mapped back to the original, the regions after a span shifted, one pass however many matches an edit has.
 */

import { describe, expect, it } from 'vitest';

import { type EditRegion, recordReplacements } from './fileEditRegions.js';
import { applyEdits } from './fileEditText.js';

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

/** Record one replacement in place, as one edit with one match does. */
function recordReplacement(
  regions: EditRegion[],
  start: number,
  end: number,
  length: number,
): void {
  regions.splice(
    0,
    regions.length,
    ...recordReplacements(regions, [{ start, end }], length),
  );
}

describe('recordReplacements', () => {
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

  it('joins a span with a region inside it, mapping its end past that region', () => {
    // The region turned 5 original characters into 2; the span swallows it.
    const regions = [region(3, 8, 3, 5)];
    recordReplacement(regions, 0, 7, 1);
    expect(regions).toEqual([region(0, 10, 0, 1)]);
  });

  it('records many spans of one edit as it records them one by one', () => {
    let seed = 3;
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    for (let round = 0; round < 200; round++) {
      const before = [region(2, 4, 2, 7), region(20, 20, 23, 26)];
      const spans: { start: number; end: number }[] = [];
      for (let at = random(4); at < 40; at += 1 + random(6)) {
        const end = at + random(4);
        spans.push({ start: at, end });
        at = end;
      }
      const length = random(4);
      const oneByOne = before.map((r) => ({ ...r }));
      for (const span of [...spans].reverse())
        recordReplacement(oneByOne, span.start, span.end, length);
      expect(recordReplacements(before, spans, length)).toEqual(oneByOne);
    }
  });

  it('records 200,000 matches of one edit without slowing by their square', () => {
    const lines = 200_000;
    const started = Date.now();
    const { text, regions } = applyEdits('a\n'.repeat(lines), [
      { oldText: 'a', newText: 'bb', count: lines },
    ]);
    expect([text.length, regions.length]).toEqual([3 * lines, lines]);
    // Linear work takes well under a second; the quadratic version this
    // replaced took minutes.
    expect(Date.now() - started).toBeLessThan(5000);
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
