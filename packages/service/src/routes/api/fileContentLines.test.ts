/**
 * Partial reads of a text (Decisions 101, 111, 115): lines numbered as an editor numbers them, a range returned with its own line endings, a window clamped to the file and refused when it starts past the end; and `find`: literal, case-sensitive, one entry per matching line, 1-based columns and a 400-character clip in code points that never splits one, 50 lines a page with `nextStartLine`.
 */

import {
  FIND_MAX_MATCHES,
  FIND_TEXT_MAX_CHARS,
} from '@karmaniverous/jeeves-server-core';
import { describe, expect, it } from 'vitest';

import {
  clipAround,
  fileLines,
  findInLines,
  lineWindow,
  readLines,
} from './fileContentLines.js';

describe('fileLines', () => {
  it.each([
    ['', 0],
    ['a', 1],
    ['a\n', 1],
    ['a\nb', 2],
    ['a\r\nb\r\n', 2],
    ['a\n\n', 2],
    ['\n', 1],
  ])('counts %j as %i lines', (content, count) => {
    expect(fileLines(content)).toHaveLength(count);
  });
});

describe('lineWindow', () => {
  it('defaults to the whole file', () => {
    expect(lineWindow(10, {})).toEqual({
      lineStart: 1,
      lineEnd: 10,
      totalLines: 10,
    });
  });

  it('takes lineCount lines from startLine, clamped to the file', () => {
    expect(lineWindow(10, { startLine: 4, lineCount: 3 })).toMatchObject({
      lineStart: 4,
      lineEnd: 6,
    });
    expect(lineWindow(10, { startLine: 9, lineCount: 5 }).lineEnd).toBe(10);
    expect(lineWindow(10, { lineCount: 2 })).toMatchObject({
      lineStart: 1,
      lineEnd: 2,
    });
    expect(lineWindow(10, { startLine: 10 })).toMatchObject({
      lineStart: 10,
      lineEnd: 10,
    });
  });

  it('refuses a startLine past the end, saying how long the file is', () => {
    expect(() => lineWindow(10, { startLine: 11 })).toThrow(
      expect.objectContaining({
        statusCode: 400,
        code: 'SERVER_INVALID_REQUEST',
        message: 'startLine 11 is past the end of the file, which has 10 lines',
      }),
    );
  });

  it('answers an empty file as line 1 with nothing in it', () => {
    expect(lineWindow(0, {})).toEqual({
      lineStart: 1,
      lineEnd: 0,
      totalLines: 0,
    });
    expect(() => lineWindow(0, { startLine: 2 })).toThrow();
  });
});

describe('readLines', () => {
  const mixed = 'one\r\ntwo\nthree\rfour\n';

  it('returns the lines with their own line endings', () => {
    expect(readLines(mixed, { startLine: 1, lineCount: 2 })).toEqual({
      content: 'one\r\ntwo\n',
      lineStart: 1,
      lineEnd: 2,
      totalLines: 4,
    });
    expect(readLines(mixed, { startLine: 3 }).content).toBe('three\rfour\n');
  });

  it('returns a last line without a break as it is', () => {
    expect(readLines('a\nb', { startLine: 2 })).toMatchObject({
      content: 'b',
      lineEnd: 2,
      totalLines: 2,
    });
  });

  it('joins back to the whole file when read in pieces', () => {
    const pieces = [1, 2, 3, 4].map(
      (startLine) => readLines(mixed, { startLine, lineCount: 1 }).content,
    );
    expect(pieces.join('')).toBe(mixed);
  });
});

describe('findInLines', () => {
  const text = 'alpha beta\nBeta gamma\nbeta beta\n\nlast beta';

  it('lists each matching line once, with the column of its first match', () => {
    expect(findInLines(text, 'beta', {})).toEqual({
      lineStart: 1,
      lineEnd: 5,
      totalLines: 5,
      matches: [
        { line: 1, column: 7, text: 'alpha beta', clipped: false },
        { line: 3, column: 1, text: 'beta beta', clipped: false },
        { line: 5, column: 6, text: 'last beta', clipped: false },
      ],
      totalMatches: 3,
      truncated: false,
    });
  });

  it('counts columns on line 1 after a byte order mark, as an editor does', () => {
    expect(findInLines('\uFEFFabc\nabc\n', 'a', {}).matches).toEqual([
      { line: 1, column: 1, text: 'abc', clipped: false },
      { line: 2, column: 1, text: 'abc', clipped: false },
    ]);
  });

  it('is literal: no pattern syntax, and a line break never matches', () => {
    expect(findInLines('a.c\nabc\n', 'a.c', {}).matches).toEqual([
      { line: 1, column: 1, text: 'a.c', clipped: false },
    ]);
    expect(findInLines('a\r\nb', 'a\r', {}).totalMatches).toBe(0);
  });

  it('searches only the window asked for', () => {
    const result = findInLines(text, 'beta', { startLine: 2, lineCount: 3 });
    expect([result.lineStart, result.lineEnd, result.totalMatches]).toEqual([
      2, 4, 1,
    ]);
    expect(result.matches.map((m) => m.line)).toEqual([3]);
  });

  it('counts columns in code points', () => {
    expect(findInLines('😀😀 x', 'x', {}).matches[0].column).toBe(4);
  });

  it('pages 50 lines at a time through nextStartLine', () => {
    const many = Array.from({ length: 120 }, (_v, i) =>
      i % 10 === 9 ? 'skip' : `hit ${String(i + 1)}`,
    ).join('\n');
    const first = findInLines(many, 'hit', {});
    expect(first.matches).toHaveLength(FIND_MAX_MATCHES);
    // 108 lines match in all; the 51st is line 56 (5 skips before it).
    expect([first.totalMatches, first.truncated, first.nextStartLine]).toEqual([
      108,
      true,
      56,
    ]);
    const second = findInLines(many, 'hit', { startLine: first.nextStartLine });
    expect(second.matches[0].line).toBe(56);
    expect([second.totalMatches, second.truncated]).toEqual([58, true]);
    const third = findInLines(many, 'hit', { startLine: second.nextStartLine });
    expect([third.matches.length, third.truncated]).toEqual([8, false]);
    expect(third).not.toHaveProperty('nextStartLine');
    const seen = [first, second, third].flatMap((r) => r.matches);
    expect(new Set(seen.map((m) => m.line)).size).toBe(108);
  });

  it('is not truncated at exactly 50 matching lines', () => {
    const fifty = Array.from({ length: 50 }, () => 'hit').join('\n');
    const result = findInLines(fifty, 'hit', {});
    expect([result.matches.length, result.truncated]).toEqual([50, false]);
  });
});

describe('clipAround', () => {
  const max = FIND_TEXT_MAX_CHARS;

  it('returns a line of exactly the limit whole, and clips one over it', () => {
    const exact = 'x'.repeat(max - 1) + 'y';
    expect(clipAround(exact, max - 1, 'y')).toEqual({
      text: exact,
      clipped: false,
    });
    const over = clipAround(`${exact}z`, max - 1, 'y');
    expect([over.clipped, Array.from(over.text).length]).toEqual([true, max]);
  });

  it('centres the match in the clip', () => {
    const line = 'a'.repeat(1000) + 'NEEDLE' + 'b'.repeat(1000);
    const { text } = clipAround(line, 1000, 'NEEDLE');
    expect(text.length).toBe(max);
    expect(text.indexOf('NEEDLE')).toBe((max - 6) / 2);
  });

  it('starts at the line start for a match near it, and ends at its end near that', () => {
    const line = 'ab' + 'c'.repeat(1000) + 'yz';
    expect(clipAround(line, 0, 'ab').text).toBe(line.slice(0, max));
    expect(clipAround(line, 1002, 'yz').text).toBe(line.slice(-max));
  });

  it('starts at the match when it is longer than the clip', () => {
    const find = 'N'.repeat(max + 50);
    const { text } = clipAround(`pre ${find} post`, 4, find);
    expect(text).toBe('N'.repeat(max));
  });

  it('counts code points and never splits a surrogate pair', () => {
    const line = '😀'.repeat(300) + 'x' + '😀'.repeat(300);
    const { text, clipped } = clipAround(line, 600, 'x');
    expect(clipped).toBe(true);
    expect(Array.from(text)).toHaveLength(max);
    // No half of a surrogate pair at either edge.
    expect(Array.from(text).join('')).toBe(text);
    expect(text.startsWith('😀') && text.endsWith('😀')).toBe(true);
    expect(Array.from(text).indexOf('x')).toBe(Math.floor((max - 1) / 2));
  });
});
