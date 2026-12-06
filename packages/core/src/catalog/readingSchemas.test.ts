/**
 * The reading additions of `fileContent` (Decisions 49, 63, 75) and `fileWrite`'s `expectedSha256` (Decision 78): `maxBytes` arrives as a query string and validates as a positive integer (so the number the MCP tool fixes passes the published schema), `binary` takes only `refuse`, `expectedSha256` is a hex SHA-256 in either case, and every new field may be left out. From 3.18 (Decisions 101, 111, 115): `startLine` and `lineCount` are positive integers from a query string or a number, and `find` is one line of at most 1,000 code points.
 */

import { describe, expect, it } from 'vitest';

import {
  fileContentQuerySchema,
  fileWriteBodySchema,
} from './contentSchemas.js';
import {
  FIND_MAX_CHARS,
  FIND_MAX_MATCHES,
  FIND_TEXT_MAX_CHARS,
} from './readingSchemas.js';
import { SERVER_CATALOG } from './serverCatalog.js';

/** `fileContent`'s whole query: share parameters and its own. */
const query = SERVER_CATALOG.byName('fileContent').query;

describe('fileContent query', () => {
  it('coerces maxBytes from the query string, and takes the fixed number', () => {
    expect(query.parse({ maxBytes: '1048576' }).maxBytes).toBe(1048576);
    expect(query.parse({ maxBytes: 1048576 }).maxBytes).toBe(1048576);
  });

  it.each(['0', '-1', '1.5', 'x'])('refuses maxBytes %s', (maxBytes) => {
    expect(query.safeParse({ maxBytes }).success).toBe(false);
  });

  it('takes binary refuse and nothing else', () => {
    expect(query.parse({ binary: 'refuse' }).binary).toBe('refuse');
    expect(query.safeParse({ binary: 'allow' }).success).toBe(false);
  });

  it('leaves every new field optional (HTTP callers unchanged)', () => {
    expect(fileContentQuerySchema.parse({})).toEqual({});
  });
});

describe('fileContent startLine, lineCount and find (Decisions 101, 111, 115)', () => {
  it('coerces line numbers from the query string, and takes numbers', () => {
    expect(query.parse({ startLine: '12', lineCount: 40 })).toEqual({
      startLine: 12,
      lineCount: 40,
    });
  });

  it.each(['0', '-3', '2.5', 'ten'])('refuses line number %s', (value) => {
    expect(query.safeParse({ startLine: value }).success).toBe(false);
    expect(query.safeParse({ lineCount: value }).success).toBe(false);
  });

  it('takes a find of exactly the limit, counted in code points', () => {
    const astral = '😀'.repeat(FIND_MAX_CHARS);
    expect(astral.length).toBe(2 * FIND_MAX_CHARS);
    expect(query.parse({ find: astral }).find).toBe(astral);
    expect(query.safeParse({ find: `${astral}x` }).success).toBe(false);
  });

  it.each(['', 'a\nb', 'a\rb', 'a\r\n'])('refuses find %j', (find) => {
    expect(query.safeParse({ find }).success).toBe(false);
  });

  it('says why a find with a line break is refused', () => {
    const result = query.safeParse({ find: 'a\nb' });
    expect(result.error?.issues[0]?.message).toBe(
      'find matches within one line: it may not contain a line break.',
    );
  });

  it('keeps the limits the guides state', () => {
    expect([FIND_MAX_CHARS, FIND_MAX_MATCHES, FIND_TEXT_MAX_CHARS]).toEqual([
      1000, 50, 400,
    ]);
  });
});

describe('fileWrite expectedSha256 (Decision 78)', () => {
  const hex = 'ab'.repeat(32);

  it.each([hex, hex.toUpperCase()])('takes a hex SHA-256 (%s)', (value) => {
    expect(
      fileWriteBodySchema.parse({ content: 'x', expectedSha256: value }),
    ).toEqual({ content: 'x', expectedSha256: value });
  });

  it.each(['abc', hex + 'a', 'g'.repeat(64), ` ${hex}`])(
    'refuses %s',
    (expectedSha256) => {
      expect(
        fileWriteBodySchema.safeParse({ content: 'x', expectedSha256 }).success,
      ).toBe(false);
    },
  );

  it('may be left out', () => {
    expect(fileWriteBodySchema.parse({ content: 'x' })).toEqual({
      content: 'x',
    });
  });
});
