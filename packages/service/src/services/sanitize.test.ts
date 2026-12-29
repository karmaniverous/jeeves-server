import { describe, expect, it } from 'vitest';

import { sanitizeHtml } from './sanitize.js';

describe('sanitizeHtml removes', () => {
  it.each([
    ['script', '<p>a</p><script>alert(1)</script>', '<p>a</p>'],
    ['iframe', '<iframe src="https://x"></iframe>b', 'b'],
    ['object and embed', '<object data="x"></object><embed src="x">c', 'c'],
    [
      'base and meta',
      '<base href="https://x"><meta http-equiv="refresh">d',
      'd',
    ],
    [
      'form, keeping its text',
      '<form action="/x">t<button>b</button></form>',
      'tb',
    ],
    ['a text input', '<input type="text" value="v">e', 'e'],
    ['a checkbox outside a task list', '<input type="checkbox" checked>f', 'f'],
    [
      'a task-list input that is not a checkbox',
      '<input class="task-list-item-checkbox" type="text">g',
      'g',
    ],
    ['event handlers', '<img src="x" onerror="alert(1)">', '<img src="x">'],
    ['javascript: links', '<a href="javascript:alert(1)">j</a>', '<a>j</a>'],
    [
      'javascript: hidden by whitespace and case',
      '<a href=" JaVa\tScRiPt:alert(1)">j</a>',
      '<a>j</a>',
    ],
    ['vbscript: links', '<a href="vbscript:msgbox(1)">v</a>', '<a>v</a>'],
    ['other schemes', '<a href="tel:123">t</a>', '<a>t</a>'],
    [
      'non-image data: URLs',
      '<a href="data:text/html,x">a</a><img src="data:text/html,x">',
      '<a>a</a><img>',
    ],
    [
      'unlisted data- attributes',
      '<p data-source-start="1" data-x="y">p</p>',
      '<p data-source-start="1">p</p>',
    ],
    ['the name attribute', '<img name="cookie" src="x">', '<img src="x">'],
    ['comments', '<p>a<!-- c --></p>', '<p>a</p>'],
    [
      'foreignObject',
      '<svg><foreignObject><p>x</p></foreignObject></svg>',
      '<svg></svg>',
    ],
    [
      'use with an external reference, not a same-document one',
      '<svg><use href="https://x/s.svg#a"></use><use xlink:href="data:image/svg+xml,x#a"></use><use href=" #a"></use></svg>',
      '<svg><use></use><use></use><use href="#a"></use></svg>',
    ],
    [
      'SMIL animation of href',
      '<svg><a><animate attributeName="href" to="javascript:alert(1)"></animate><set attributeName="href" to="x"></set>t</a></svg>',
      '<svg><a>t</a></svg>',
    ],
  ])(
    '%s',
    {
      meta: {
        harm: 'access',
        catches:
          'A script in a document runs with the rights of whoever opens it.',
      },
    },
    (_name, input, expected) => {
      expect(sanitizeHtml(input)).toBe(expected);
    },
  );
});
