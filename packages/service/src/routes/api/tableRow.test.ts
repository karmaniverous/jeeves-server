/**
 * Table rows as edit-cell addresses them: column 0 is the first data cell,
 * inside a block quote too, and joining gives the line back byte for byte.
 */

import { describe, expect, it } from 'vitest';

import { joinTableRow, splitTableRow } from './tableRow.js';

/** The data cells of a line, trimmed. */
const cells = (line: string) => {
  const row = splitTableRow(line);
  return row.parts
    .slice(row.first, row.first + row.count)
    .map((cell) => cell.trim());
};

describe('splitTableRow', () => {
  it.each([
    ['| a | b |', ['a', 'b']],
    ['a | b', ['a', 'b']],
    ['| a | b', ['a', 'b']],
    ['a | b |  ', ['a', 'b']],
    ['| a\\|b | c |', ['a\\|b', 'c']],
    ['> | a | b |', ['a', 'b']],
    ['> > | a | b |', ['a', 'b']],
    ['  >| a | b |', ['a', 'b']],
    ['> a | b', ['a', 'b']],
  ])('%s has the cells %j', (line, expected) => {
    expect(cells(line)).toEqual(expected);
  });

  it.each(['| a | b |', '> | a\\|x | b |  ', '>>a|b', ''])(
    'joins %j back as it was',
    (line) => {
      expect(joinTableRow(splitTableRow(line))).toBe(line);
    },
  );

  it('keeps the block-quote prefix when a cell changes', () => {
    const row = splitTableRow('> | a | b |');
    row.parts[row.first] = ' z ';
    expect(joinTableRow(row)).toBe('> | z | b |');
  });
});
