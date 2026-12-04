/**
 * Deep share link rewriting at its edges: a link back to a page already on
 * the stack truncates the stack (no depth spent), a link that escapes the
 * root is stripped, entries of a share rooted at `/` link without a double
 * slash, images that aren't raw URLs are left alone, and a raw URL that
 * isn't valid percent-encoding is signed as written.
 */

import * as cheerio from 'cheerio';
import { describe, expect, it } from 'vitest';

import { computeDeepShareKey, computePathKey } from '../util/crypto.js';
import {
  authenticateRawUrl,
  computeEntryLink,
  rewriteImageAuth,
  rewriteLinksForDeepShare,
} from './deepShareLinks.js';
import { decodeStack, encodeStack } from './deepShareStack.js';

const seed = 'test-seed-12345';

/** The href of the single link in `html`, its query parsed. */
function linkOf(html: string): { path: string; query: URLSearchParams } {
  const href = cheerio.load(html)('a').attr('href') ?? '';
  const url = new URL(href, 'http://host');
  return { path: url.pathname, query: url.searchParams };
}

describe('rewriteLinksForDeepShare', () => {
  it('truncates the stack on a link back to a page already on it', () => {
    // Reached /a.md → /b.md; /b.md links back to /a.md.
    const stack = encodeStack(['/a.md', '/b.md']);
    const html = rewriteLinksForDeepShare(
      '<a href="/a.md">back</a>',
      seed,
      '/b.md',
      2,
      false,
      stack,
      undefined,
    );
    const { path, query } = linkOf(html);
    expect(path).toBe('/browse/a.md');
    const s = query.get('s') ?? '';
    expect(decodeStack(s)).toEqual(['/a.md']);
    expect(query.get('k')).toBe(
      computeDeepShareKey(seed, '/a.md', {
        depth: 2,
        dirs: false,
        stack: s,
        exp: undefined,
      }),
    );
  });

  it('strips a link that escapes the root, keeping its text', () => {
    const html = rewriteLinksForDeepShare(
      '<p><a href="../../etc/passwd">secret</a></p>',
      seed,
      '/repo/README.md',
      2,
      false,
      '',
      undefined,
    );
    expect(html).toBe('<p>secret</p>');
  });

  it('leaves images that are not raw URLs as written', () => {
    const html = rewriteLinksForDeepShare(
      '<img src="https://example.com/a.png"><img alt="none">',
      seed,
      '/repo/README.md',
      2,
      false,
      '',
      undefined,
    );
    expect(html).toBe('<img src="https://example.com/a.png"><img alt="none">');
  });
});

describe('rewriteImageAuth', () => {
  it('signs only /api/raw/ images', () => {
    const $ = cheerio.load(
      '<img src="/api/raw/r/a.png"><img src="/browse/r/b.png">',
      null,
      false,
    );
    rewriteImageAuth($, seed);
    const [raw, page] = $('img')
      .toArray()
      .map((el) => $(el).attr('src'));
    expect(raw).toBe(`/api/raw/r/a.png?k=${computePathKey(seed, '/r/a.png')}`);
    expect(page).toBe('/browse/r/b.png');
  });
});

describe('computeEntryLink', () => {
  it('links an entry of the root directory without a double slash', () => {
    const context = {
      maxDepth: 1,
      dirs: false,
      stackCompressed: encodeStack(['/']),
      exp: undefined,
    };
    const link = computeEntryLink(seed, '/', 'notes.md', false, context);
    const { path, query } = linkOf(`<a href="${link ?? ''}"></a>`);
    expect(path).toBe('/browse/notes.md');
    expect(decodeStack(query.get('s') ?? '')).toEqual(['/', '/notes.md']);
  });
});

describe('authenticateRawUrl', () => {
  it('signs a raw URL with malformed percent-encoding as written', () => {
    expect(authenticateRawUrl('/api/raw/r/100%.png', seed)).toBe(
      `/api/raw/r/100%.png?k=${computePathKey(seed, '/r/100%.png')}`,
    );
  });
});
