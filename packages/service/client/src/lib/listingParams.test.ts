/**
 * A listing's sort and filters in the page URL (Decision 40): read leniently, written beside the page's other parameters, and the sort a header click asks for; and the depth remembered per history entry.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadListingDepth, saveListingDepth } from './listingDepth';
import {
  listingKey,
  listingParamsOf,
  sortedBy,
  withListingParams,
} from './listingParams';

describe('listingParamsOf', () => {
  it('reads the four parameters', () => {
    expect(
      listingParamsOf(
        new URLSearchParams('sort=size&order=desc&name=a&type=md&k=x'),
      ),
    ).toEqual({ sort: 'size', order: 'desc', name: 'a', type: '.md' });
  });

  it.each([
    ['md', '.md'],
    ['MD', '.md'],
    ['.Md', '.md'],
    ['Files', 'files'],
    ['FOLDERS', 'folders'],
  ])('reads type %j as %j, as the server does', (type, expected) => {
    expect(listingParamsOf(new URLSearchParams({ type })).type).toBe(expected);
  });

  it('leaves out unknown and empty values', () => {
    expect(
      listingParamsOf(new URLSearchParams('sort=colour&order=up&name=&type=')),
    ).toEqual({});
  });
});

describe('withListingParams', () => {
  it('sets and clears the listing parameters, keeping the others', () => {
    const next = withListingParams(
      new URLSearchParams('k=key&name=old&type=md'),
      { sort: 'type', name: 'new' },
    );
    expect(next.toString()).toBe('k=key&name=new&sort=type');
  });
});

describe('sortedBy', () => {
  it.each([
    [{}, 'name', { sort: 'name', order: 'desc' }],
    [{ sort: 'name', order: 'desc' }, 'name', { sort: 'name', order: 'asc' }],
    [{ sort: 'size', order: 'desc' }, 'name', { sort: 'name', order: 'asc' }],
    [{}, 'size', { sort: 'size', order: 'asc' }],
    [{ sort: 'size' }, 'size', { sort: 'size', order: 'desc' }],
  ] as const)('%o, clicking %s', (params, column, expected) => {
    expect(sortedBy(params, column)).toEqual(expected);
  });

  it('keeps the filters', () => {
    expect(sortedBy({ name: 'a', type: 'md' }, 'size')).toMatchObject({
      name: 'a',
      type: 'md',
    });
  });
});

describe('listingKey', () => {
  it('is equal for equal views and differs otherwise', () => {
    expect(listingKey({ sort: 'name' })).toBe(listingKey({ sort: 'name' }));
    expect(listingKey({ sort: 'name' })).not.toBe(listingKey({ name: 'name' }));
  });
});

describe('listing depth', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('remembers a depth per location key', () => {
    saveListingDepth('a', { count: 200, scrollTop: 900 });
    expect(loadListingDepth('a')).toEqual({ count: 200, scrollTop: 900 });
    expect(loadListingDepth('b')).toBeNull();
  });

  it('ignores what it cannot read or store', () => {
    sessionStorage.setItem('jeeves-listing-depth:bad', '{"count":"x"}');
    sessionStorage.setItem('jeeves-listing-depth:junk', '{');
    expect(loadListingDepth('bad')).toBeNull();
    expect(loadListingDepth('junk')).toBeNull();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(() => {
      saveListingDepth('c', { count: 1, scrollTop: 0 });
    }).not.toThrow();
  });
});
