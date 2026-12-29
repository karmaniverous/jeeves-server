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
  it(
    'leaves links outside the shared path, external links and anchors alone',
    {
      meta: {
        harm: 'secrets',
        catches:
          'The key of a share link is added to links that lead to other websites.',
      },
    },
    () => {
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
    },
  );
});
