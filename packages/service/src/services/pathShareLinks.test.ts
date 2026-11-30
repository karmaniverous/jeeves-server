/**
 * #299: under a plain path or tree share, links in a rendered document to
 * pages the key covers carry the page's credential; others are left alone.
 */

import * as cheerio from 'cheerio';
import { describe, expect, it } from 'vitest';

import { type PathShare, rewriteLinksForPathShare } from './pathShareLinks.js';

const SHARE: PathShare = {
  seed: 'seed',
  currentPath: '/docs/guide/a.md',
  sharedPath: '/docs',
  credential: 'k=KEY&exp=9',
};

/** The hrefs of the anchors in rewritten HTML. */
const hrefs = (html: string, share: PathShare = SHARE) => {
  const $ = cheerio.load(rewriteLinksForPathShare(html, share), null, false);
  return $('a')
    .map((_i, el) => $(el).attr('href'))
    .get();
};

describe('rewriteLinksForPathShare (#299)', () => {
  it('gives links under the shared path the page credential', () => {
    expect(
      hrefs(
        [
          '<a href="b.md">b</a>',
          '<a href="../other.md#top">o</a>',
          '<a href="/browse/docs/c%20d.md">c</a>',
          '<a href="/docs/e.md?download=1">e</a>',
        ].join(''),
      ),
    ).toEqual([
      '/browse/docs/guide/b.md?k=KEY&exp=9',
      '/browse/docs/other.md?k=KEY&exp=9#top',
      '/browse/docs/c%20d.md?k=KEY&exp=9',
      '/browse/docs/e.md?download=1&k=KEY&exp=9',
    ]);
  });

  it('replaces a credential a link already carries', () => {
    expect(hrefs('<a href="b.md?k=OLD">b</a>')).toEqual([
      '/browse/docs/guide/b.md?k=KEY&exp=9',
    ]);
  });

  it('leaves links outside the shared path, external links and anchors alone', () => {
    const links = [
      '<a href="/browse/private/x.md">x</a>',
      '<a href="../../../escape.md">e</a>',
      '<a href="https://example.com/">ext</a>',
      '<a href="#section">s</a>',
      '<a href="mailto:a@b.c">m</a>',
    ];
    expect(hrefs(links.join(''))).toEqual([
      '/browse/private/x.md',
      '../../../escape.md',
      'https://example.com/',
      '#section',
      'mailto:a@b.c',
    ]);
  });

  it('does not treat a sibling with the same prefix as covered', () => {
    expect(hrefs('<a href="/browse/docs-old/x.md">x</a>')).toEqual([
      '/browse/docs-old/x.md',
    ]);
  });

  it('covers everything under a share of all roots', () => {
    expect(
      hrefs('<a href="/browse/any/x.md">x</a>', { ...SHARE, sharedPath: '' }),
    ).toEqual(['/browse/any/x.md?k=KEY&exp=9']);
  });

  it('gives raw links under the shared path the page credential', () => {
    expect(
      hrefs(
        '<a href="/api/raw/docs/f.pdf?download=1">f</a><a href="/api/raw/private/g.pdf">g</a>',
      ),
    ).toEqual([
      '/api/raw/docs/f.pdf?download=1&k=KEY&exp=9',
      '/api/raw/private/g.pdf',
    ]);
  });

  it('without a credential, rewrites only images', () => {
    const html = rewriteLinksForPathShare(
      '<a href="b.md">b</a><img src="/api/raw/docs/i.png">',
      { ...SHARE, credential: undefined },
    );
    expect(html).toContain('<a href="b.md">');
    expect(html).toMatch(/<img src="\/api\/raw\/docs\/i\.png\?k=[0-9a-f]+/);
  });
});
