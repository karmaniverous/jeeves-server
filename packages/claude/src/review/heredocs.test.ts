import { describe, expect, it } from 'vitest';

import { skipHeredocBodies } from './heredocs.js';
import { newReader } from './reader.js';

/**
 * Where the reader stands after skipping heredoc bodies from the start.
 *
 * @param text - The text after the opening line.
 * @param heredocs - The heredocs opened.
 * @returns The rest of the text.
 */
const rest = (
  text: string,
  heredocs: { delimiter: string; tabs: boolean }[],
): string => {
  const reader = newReader(text, false);
  reader.heredocs = heredocs.map((heredoc) => ({ ...heredoc, owner: 0 }));
  skipHeredocBodies(reader);
  expect(reader.heredocs).toEqual([]);
  return text.slice(reader.at);
};

describe('skipHeredocBodies, bodies', () => {
  it('records where each body is and which command opened it', () => {
    const text = 'a\nA\nb\nB\nnext';
    const reader = newReader(text, false);
    reader.heredocs = [
      { delimiter: 'A', tabs: false, owner: 3 },
      { delimiter: 'B', tabs: false, owner: 7 },
    ];
    skipHeredocBodies(reader);
    expect(
      reader.bodies.map(({ start, end, owner }) => [
        text.slice(start, end),
        owner,
      ]),
    ).toEqual([
      ['a\nA\n', 3],
      ['b\nB\n', 7],
    ]);
  });
});

describe('skipHeredocBodies', () => {
  it.each([
    ['a\nEOF\nnext', [{ delimiter: 'EOF', tabs: false }], 'next'],
    ['\tEOF\nnext', [{ delimiter: 'EOF', tabs: false }], ''],
    ['\tEOF\nnext', [{ delimiter: 'EOF', tabs: true }], 'next'],
    ['\t EOF\nEOF\nnext', [{ delimiter: 'EOF', tabs: true }], 'next'],
    ['EOF\r\nnext', [{ delimiter: 'EOF', tabs: false }], 'next'],
    [
      'a\nA\nb\nB\nnext',
      [
        { delimiter: 'A', tabs: false },
        { delimiter: 'B', tabs: false },
      ],
      'next',
    ],
    [
      'a\nB\nnext',
      [
        { delimiter: 'A', tabs: false },
        { delimiter: 'B', tabs: false },
      ],
      '',
    ],
    ['next', [], 'next'],
  ])('skips %j', (text, heredocs, left) => {
    expect(rest(text, heredocs)).toBe(left);
  });
});
