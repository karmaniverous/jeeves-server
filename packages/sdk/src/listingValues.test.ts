/**
 * The folder listing values the SDK exports (T12b) are the ones `browse` takes: every sort and order validates against the entry's query schema and nothing else does, and `BROWSE_LIMIT_MAX` is its largest batch.
 */

import { SERVER_CATALOG } from '@karmaniverous/jeeves-server-core/catalog';
import { describe, expect, it } from 'vitest';

import { BROWSE_LIMIT_MAX, BROWSE_ORDERS, BROWSE_SORTS } from './index.js';

const browse = SERVER_CATALOG.entries.find((e) => e.name === 'browse');
if (!browse?.query) throw new Error('browse has no query schema');
const query = browse.query;

/** Whether `browse` takes this query. */
const takes = (input: Record<string, unknown>) =>
  query.safeParse(input).success;

describe('listing values', () => {
  it('are the sorts and orders browse takes, and no others', () => {
    expect(BROWSE_SORTS).toEqual(['name', 'size', 'modified', 'type']);
    expect(BROWSE_ORDERS).toEqual(['asc', 'desc']);
    for (const sort of BROWSE_SORTS) expect(takes({ sort })).toBe(true);
    for (const order of BROWSE_ORDERS) expect(takes({ order })).toBe(true);
    expect(takes({ sort: 'created' })).toBe(false);
    expect(takes({ order: 'up' })).toBe(false);
  });

  it('give the largest batch browse returns', () => {
    expect(takes({ limit: String(BROWSE_LIMIT_MAX) })).toBe(true);
    expect(takes({ limit: String(BROWSE_LIMIT_MAX + 1) })).toBe(false);
  });
});
