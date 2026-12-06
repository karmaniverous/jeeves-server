/**
 * Line positions for the `fileEdit` diff: the line a position is on under each kind of line break (a position between the CR and LF of one break included), a text as lines with their breaks, line breaks counted in a stretch, and a byte cut that never splits a character.
 */

import { describe, expect, it } from 'vitest';

import {
  clipToBytes,
  countBreaks,
  lineEndOf,
  linesOf,
  lineStartOf,
} from './linePositions.js';

describe('clipToBytes', () => {
  it.each([
    ['abc', 3, 'abc'],
    ['abc', 2, 'ab'],
    ['aé', 2, 'a'],
    ['a😀b', 4, 'a'],
    ['a😀b', 5, 'a😀'],
    ['', 0, ''],
  ])('cuts %j to %i bytes as %j', (text, max, expected) => {
    expect(clipToBytes(text, max)).toBe(expected);
  });
});

describe('line bounds', () => {
  const text = 'ab\r\ncd\ne\rf';

  it.each([
    [0, 0, 4],
    [1, 0, 4],
    [2, 0, 4],
    // Between the CR and LF of one break: still the first line.
    [3, 0, 4],
    [4, 4, 7],
    [6, 4, 7],
    [7, 7, 9],
    [9, 9, 10],
    [10, 9, 10],
  ])('puts position %i on the line from %i to %i', (at, start, end) => {
    expect([lineStartOf(text, at), lineEndOf(text, at)]).toEqual([start, end]);
  });
});

describe('linesOf', () => {
  it('keeps each line with its own break', () => {
    expect(linesOf('ab\r\ncd\ne\rf')).toEqual(['ab\r\n', 'cd\n', 'e\r', 'f']);
    expect(linesOf('a\n')).toEqual(['a\n']);
    expect(linesOf('')).toEqual([]);
  });
});

describe('countBreaks', () => {
  const text = 'ab\r\ncd\ne\rf';

  it('counts a CRLF once, and only breaks that start in the stretch', () => {
    expect(countBreaks(text, 0, text.length)).toBe(3);
    expect(countBreaks(text, 0, 2)).toBe(0);
    expect(countBreaks(text, 0, 3)).toBe(1);
    expect(countBreaks(text, 4, 7)).toBe(1);
    expect(countBreaks(text, 7, 7)).toBe(0);
  });
});
