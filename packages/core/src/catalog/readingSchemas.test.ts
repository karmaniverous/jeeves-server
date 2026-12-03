/**
 * The reading additions of `fileContent` (Decisions 49, 63, 75) and `fileWrite`'s `expectedSha256` (Decision 78): `maxBytes` arrives as a query string and validates as a positive integer (so the number the MCP tool fixes passes the published schema), `binary` takes only `refuse`, `expectedSha256` is a hex SHA-256 in either case, and every new field may be left out.
 */

import { describe, expect, it } from 'vitest';

import {
  fileContentQuerySchema,
  fileWriteBodySchema,
} from './contentSchemas.js';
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
