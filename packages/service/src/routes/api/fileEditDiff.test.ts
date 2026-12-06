/**
 * `unifiedDiff` (Decisions 106, 115): a standard unified diff built from the edits' positions, with 3 lines of context, hunks merged when their context meets, the line numbers of both sides, CRLF and missing final line breaks handled, and a byte cap that never splits a character. Checked by applying the diff back to the original.
 */

import { describe, expect, it } from 'vitest';

import { unifiedDiff } from './fileEditDiff.js';
import { applyEdits } from './fileEditText.js';

type Edits = Parameters<typeof applyEdits>[1];

/** The diff of an edit list, uncapped. */
function diffOf(original: string, edits: Edits, cap = 1 << 30) {
  const { text, regions } = applyEdits(original, edits);
  return { text, ...unifiedDiff('/j/a.md', original, text, regions, cap) };
}

/** A text's lines without their breaks, as a diff prints them. */
const printed = (text: string): string[] => {
  const lines = text.split(/\r\n|\r|\n/);
  if (lines.at(-1) === '') lines.pop();
  return lines;
};

/**
 * Apply a unified diff to the printed lines of a text, checking every
 * context and removed line against it.
 */
function patch(original: string, diff: string): string[] {
  const out: string[] = [];
  const source = printed(original);
  let at = 0;
  for (const line of diff.split('\n').slice(2)) {
    const header = /^@@ -(\d+),(\d+) \+(\d+),(\d+) @@$/.exec(line);
    if (header) {
      const start =
        Number(header[2]) === 0 ? Number(header[1]) : Number(header[1]) - 1;
      out.push(...source.slice(at, start));
      at = start;
      // The new side starts where the output now stands.
      expect(Number(header[4]) === 0 ? out.length : out.length + 1).toBe(
        Number(header[3]),
      );
    } else if (line.startsWith(' ') || line.startsWith('-')) {
      expect(source[at]).toBe(line.slice(1));
      if (line.startsWith(' ')) out.push(line.slice(1));
      at++;
    } else if (line.startsWith('+')) out.push(line.slice(1));
  }
  return [...out, ...source.slice(at)];
}

const numbered = (n: number, eol = '\n') =>
  Array.from({ length: n }, (_v, i) => `line ${String(i + 1)}${eol}`).join('');

describe('unifiedDiff', () => {
  it('shows one change with 3 lines of context and both line ranges', () => {
    const { diff, truncated } = diffOf(numbered(10), [
      { oldText: 'line 5', newText: 'LINE FIVE' },
    ]);
    expect(diff).toBe(
      [
        '--- a/j/a.md',
        '+++ b/j/a.md',
        '@@ -2,7 +2,7 @@',
        ' line 2',
        ' line 3',
        ' line 4',
        '-line 5',
        '+LINE FIVE',
        ' line 6',
        ' line 7',
        ' line 8',
        '',
      ].join('\n'),
    );
    expect(truncated).toBe(false);
  });

  it('gives less context at the edges of the file', () => {
    expect(diffOf('a\nb\nc\n', [{ oldText: 'a', newText: 'A' }]).diff).toBe(
      '--- a/j/a.md\n+++ b/j/a.md\n@@ -1,3 +1,3 @@\n-a\n+A\n b\n c\n',
    );
  });

  it('merges hunks whose context meets, and keeps distant ones apart', () => {
    const near = diffOf(numbered(20), [
      { oldText: 'line 3\n', newText: 'three\n' },
      { oldText: 'line 10\n', newText: 'ten\n' },
    ]).diff;
    expect(near.match(/^@@/gm)).toHaveLength(1);
    expect(near).toContain('@@ -1,13 +1,13 @@');
    const far = diffOf(numbered(20), [
      { oldText: 'line 3\n', newText: 'three\n' },
      { oldText: 'line 11\n', newText: 'eleven\n' },
    ]).diff;
    expect(far.match(/^@@.*$/gm)).toEqual([
      '@@ -1,6 +1,6 @@',
      '@@ -8,7 +8,7 @@',
    ]);
  });

  it('numbers the new side by the lines earlier hunks added or removed', () => {
    const { diff } = diffOf(numbered(30), [
      { oldText: 'line 2\n', newText: 'a\nb\nc\n' },
      { oldText: 'line 20\nline 21\n', newText: '' },
    ]);
    expect(diff.match(/^@@.*$/gm)).toEqual([
      '@@ -1,5 +1,7 @@',
      '@@ -17,8 +19,6 @@',
    ]);
  });

  it('joins edits on one line into one changed line', () => {
    const { diff } = diffOf('alpha beta gamma\n', [
      { oldText: 'alpha', newText: 'A' },
      { oldText: 'gamma', newText: 'G' },
    ]);
    expect(diff).toBe(
      '--- a/j/a.md\n+++ b/j/a.md\n@@ -1,1 +1,1 @@\n-alpha beta gamma\n+A beta G\n',
    );
  });

  it('prints CRLF lines without their break, and a pure insertion as added lines', () => {
    const { diff } = diffOf('a\r\nb\r\nc\r\n', [
      { oldText: 'b\r\n', newText: 'b\r\nb2\r\n' },
    ]);
    expect(diff).toBe(
      '--- a/j/a.md\n+++ b/j/a.md\n@@ -1,3 +1,4 @@\n a\n b\n+b2\n c\n',
    );
  });

  it('marks a last line without a line break', () => {
    expect(diffOf('a\nb', [{ oldText: 'b', newText: 'b\nc' }]).diff).toBe(
      '--- a/j/a.md\n+++ b/j/a.md\n@@ -1,2 +1,3 @@\n a\n-b\n\\ No newline at end of file\n+b\n+c\n\\ No newline at end of file\n',
    );
  });

  it('diffs a file emptied', () => {
    expect(diffOf('only\n', [{ oldText: 'only\n', newText: '' }]).diff).toBe(
      '--- a/j/a.md\n+++ b/j/a.md\n@@ -1,1 +0,0 @@\n-only\n',
    );
  });

  it('is empty when the edits put the text back as it was', () => {
    const { text, diff, truncated } = diffOf('a b c\n', [
      { oldText: 'b', newText: 'X' },
      { oldText: 'X', newText: 'b' },
    ]);
    expect([text, diff, truncated]).toEqual(['a b c\n', '', false]);
  });

  it('applies back to the original for random edits in any line ending', () => {
    let seed = 11;
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    for (let round = 0; round < 150; round++) {
      const eol = ['\n', '\r\n', '\r'][round % 3];
      const lines = Array.from(
        { length: 5 + random(40) },
        (_v, i) => `row ${String(i)} of ${String(round)}`,
      );
      const original = lines.join(eol) + (round % 2 ? eol : '');
      const edits = Array.from({ length: 1 + random(4) }, (_v, i) => {
        const target = `row ${String(random(lines.length))} of`;
        const kind = random(3);
        return {
          oldText: target,
          newText:
            kind === 0
              ? `r${String(i)}`
              : kind === 1
                ? `x\ny${String(i)}\nz`
                : '',
        };
      }).filter(
        (edit, i, all) =>
          all.findIndex((e) => e.oldText === edit.oldText) === i,
      );
      const { text, diff } = diffOf(original, edits);
      expect(patch(original, diff)).toEqual(printed(text));
    }
  });
});

describe('many matches sharing lines', () => {
  it('applies back for random matches several to a line, some across line breaks', () => {
    let seed = 7;
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    const count = (text: string, part: string) => text.split(part).length - 1;
    for (let round = 0; round < 300; round++) {
      const eol = ['\n', '\r\n', '\r'][round % 3];
      const original = Array.from({ length: 1 + random(12) }, () =>
        Array.from(
          { length: 1 + random(6) },
          () => ['ab', 'b', 'x', 'yy'][random(4)],
        ).join(''),
      ).join(eol);
      const oldText = ['ab', 'b', `b${eol}a`, `b${eol}`, 'x'][random(5)];
      const matches = count(original, oldText);
      if (matches === 0) continue;
      const newText = ['', 'Q', `Q${eol}R`, 'longer text'][random(4)];
      if (newText === oldText) continue;
      const { text, diff } = diffOf(original, [
        { oldText, newText, count: matches },
      ]);
      expect([round, patch(original, diff)]).toEqual([round, printed(text)]);
    }
  });
});

describe('the diff cap', () => {
  it('cuts the diff at the cap and says so', () => {
    const { diff, truncated } = diffOf(
      numbered(4000),
      [{ oldText: 'line ', newText: 'L', count: 4000 }],
      64 * 1024,
    );
    expect(truncated).toBe(true);
    expect(Buffer.byteLength(diff)).toBeLessThanOrEqual(64 * 1024);
    expect(Buffer.byteLength(diff)).toBeGreaterThan(64 * 1024 - 8);
    expect(diff.startsWith('--- a/j/a.md\n+++ b/j/a.md\n@@ -1,')).toBe(true);
  });

  it('stops building hunks once past the cap', () => {
    const lines = 200_000;
    const started = Date.now();
    const { diff, truncated } = diffOf(
      numbered(lines),
      [{ oldText: 'line ', newText: 'L', count: lines }],
      64 * 1024,
    );
    expect(truncated).toBe(true);
    // Far fewer lines than the edit changed made it into the diff.
    expect(diff.split('\n').length).toBeLessThan(10_000);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('does not cut a diff exactly at the cap', () => {
    const whole = diffOf('a\n', [{ oldText: 'a', newText: 'b' }]).diff;
    const capped = diffOf(
      'a\n',
      [{ oldText: 'a', newText: 'b' }],
      Buffer.byteLength(whole),
    );
    expect([capped.diff, capped.truncated]).toEqual([whole, false]);
    expect(
      diffOf(
        'a\n',
        [{ oldText: 'a', newText: 'b' }],
        Buffer.byteLength(whole) - 1,
      ).truncated,
    ).toBe(true);
  });

  it('never splits a character, and never builds a huge line whole', () => {
    // Two-byte characters: one of two neighbouring caps falls inside one.
    const short = [1001, 1002].map((cap) => {
      const { diff, truncated } = diffOf(
        'é'.repeat(100_000),
        [{ oldText: 'é', newText: 'è', count: 100_000 }],
        cap,
      );
      expect(truncated).toBe(true);
      expect(diff.includes('\uFFFD')).toBe(false);
      return cap - Buffer.byteLength(diff);
    });
    expect(short.sort()).toEqual([0, 1]);
  });

  it('diffs 10,000 matches on one 1 MB line without slowing by their square', () => {
    const matches = 10_000;
    const line = `${'x'.repeat(99)},`.repeat(matches);
    const { text, regions } = applyEdits(`${line}\n`, [
      { oldText: ',', newText: ';', count: matches },
    ]);
    const started = Date.now();
    const { truncated } = unifiedDiff(
      '/j/a.md',
      `${line}\n`,
      text,
      regions,
      64 * 1024,
    );
    expect(truncated).toBe(true);
    // Each line is scanned once: milliseconds. Scanning the line once per
    // match, as before, took about half a minute here.
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
