import { describe, expect, it } from 'vitest';

import { applyEdits, type EditMismatch, occurrences } from './fileEditText.js';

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

describe('applyEdits matching', () => {
  it.each<[string, string, Edit, number]>([
    ['none', 'x y', { oldText: 'z', newText: 'q' }, 0],
    ['more than count', 'a a a', { oldText: 'a', newText: 'q' }, 3],
    ['fewer than count', 'a a', { oldText: 'a', newText: 'q', count: 3 }, 2],
  ])(
    'fails with %s matches, naming the edit',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'An edit whose text occurs several times changes the wrong place.',
      },
    },
    (_n, text, edit, found) => {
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
    },
  );
});

describe('applyEdits line endings', () => {
  it(
    'never matches half of a CRLF: a leading line break finds the whole one',
    {
      meta: {
        harm: 'data-loss',
        catches: 'An edit in a Windows file leaves half a line break behind.',
      },
    },
    () => {
      const file = 'a\r\nb\r\nc\r\n';
      expect(occurrences(file, '\nb')).toEqual([]);
      expect(occurrences(file, 'a\r')).toEqual([]);
      expect(
        applyEdits(file, [{ oldText: '\nb', newText: '\nb\nnew' }]).text,
      ).toBe('a\r\nb\r\nnew\r\nc\r\n');
      expect(applyEdits(file, [{ oldText: '\nb', newText: '' }]).text).toBe(
        'a\r\nc\r\n',
      );
      expect(
        applyEdits(file, [{ oldText: 'b\n', newText: 'B\nB2\n' }]).text,
      ).toBe('a\r\nB\r\nB2\r\nc\r\n');
      // A lone line break of the other kind still matches as sent.
      expect(
        applyEdits('a\r\nb\nc', [{ oldText: '\nc', newText: '!' }]).text,
      ).toBe('a\r\nb!');
    },
  );
});
