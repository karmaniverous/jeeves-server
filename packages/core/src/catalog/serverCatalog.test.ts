/**
 * `SERVER_CATALOG`: rules every entry keeps (a description and a response schema, a unique name, a path parameter for a wildcard) and the share parameters, on content and navigation entries alone.
 */

import { describe, expect, it } from 'vitest';

import * as root from '../index.js';
import * as browser from './index.js';
import { SERVER_CATALOG } from './serverCatalog.js';

const entries = SERVER_CATALOG.entries;

/** Content and navigation entries: they take the share parameters. */
const SHARE_QUERY_ENTRIES = entries
  .filter(
    (e) =>
      e.path.endsWith('*') || e.name === 'drives' || e.name === 'authStatus',
  )
  .map((e) => e.name);

/**
 * Field names of an object slot schema.
 *
 * @param slot - A slot schema, or undefined.
 * @returns Its keys.
 */
const keysOf = (slot: unknown): string[] =>
  Object.keys((slot as { shape?: object } | undefined)?.shape ?? {});

/**
 * An entry's query slot.
 *
 * @param entry - Catalog entry.
 * @returns Its query schema, or undefined.
 */
const querySlot = (entry: object): unknown =>
  (entry as { query?: unknown }).query;

describe('SERVER_CATALOG', () => {
  it('describes every entry and gives it a response schema', () => {
    expect(
      entries.filter((e) => e.description.length < 20).map((e) => e.name),
    ).toEqual([]);
    expect(
      entries.filter((e) => typeof e.response.safeParse !== 'function'),
    ).toEqual([]);
  });

  it('names every entry once (names are SDK methods and operationIds)', () => {
    const names = entries.map((e) => e.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('gives every wildcard route a "*" path parameter', () => {
    const wildcard = entries.filter((x) => x.path.endsWith('*'));
    expect(
      wildcard.map((e) => [e.name, keysOf((e as { params?: unknown }).params)]),
    ).toEqual(wildcard.map((e) => [e.name, ['*']]));
  });

  it.each(SHARE_QUERY_ENTRIES)(
    '%s takes the share parameters in its query',
    (name) => {
      expect(keysOf(querySlot(SERVER_CATALOG.byName(name)))).toEqual(
        expect.arrayContaining(['exp', 'd', 'dirs', 's', 'key']),
      );
    },
  );

  it('takes the share parameters nowhere else', () => {
    expect(
      entries
        .filter((x) => !SHARE_QUERY_ENTRIES.includes(x.name))
        .filter((e) => keysOf(querySlot(e)).includes('dirs'))
        .map((e) => e.name),
    ).toEqual([]);
  });

  it('is exported from the main entry and the browser-safe catalog entry', () => {
    expect(root.SERVER_CATALOG).toBe(SERVER_CATALOG);
    expect(browser.SERVER_CATALOG).toBe(SERVER_CATALOG);
    expect(root.SERVER_ERROR_CODES).toBe(browser.SERVER_ERROR_CODES);
    expect(root.shareQuerySchema).toBe(browser.shareQuerySchema);
    expect(root).not.toHaveProperty('serverEndpoints');
  });
});
