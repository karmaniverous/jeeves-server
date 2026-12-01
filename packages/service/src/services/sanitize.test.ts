// @vitest-environment node
/**
 * The content-safety sanitizer (Decision 54): what next-content-safety.md
 * removes is removed, and what the renderer and web client rely on (block
 * editing, task checkboxes, diagrams, anchors, tables) is kept.
 */

import { describe, expect, it } from 'vitest';

import { sanitizeHtml, sanitizeSvg } from './sanitize.js';
import { KEPT_DATA_ATTRIBUTES } from './sanitizePolicy.js';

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
  ])('%s', (_name, input, expected) => {
    expect(sanitizeHtml(input)).toBe(expected);
  });
});

describe('sanitizeHtml keeps', () => {
  it.each([
    [
      'headings with anchors, even when the slug names a document property',
      '<h2 id="title" tabindex="-1">Title <a class="anchor" href="#title">#</a></h2>',
    ],
    [
      'task-list checkboxes',
      '<ul class="contains-task-list"><li class="task-list-item"><input class="task-list-item-checkbox" disabled="" type="checkbox" data-checkbox-index="0"> x</li></ul>',
    ],
    [
      'diagram placeholders',
      `<div class="embedded-diagram-lazy" data-diagram-type="mermaid" data-diagram-hash="${'a'.repeat(64)}"></div>`,
    ],
    [
      'tables with alignment',
      '<table><thead><tr><th style="text-align:left">a</th></tr></thead><tbody><tr><td colspan="2">b</td></tr></tbody></table>',
    ],
    ['details', '<details open=""><summary>S</summary>body</details>'],
    [
      'http, https, mailto and relative links',
      '<a href="http://a">1</a><a href="https://a">2</a><a href="mailto:a@b">3</a><a href="../x?y#z">4</a><a href="#h">5</a>',
    ],
    ['image data: URLs', '<img src="data:image/png;base64,AA" alt="a">'],
    ['image data: URLs in any case', '<img src="data:IMAGE/png;base64,AA">'],
    [
      'a leading style element',
      '<style>p{color:red}</style><p class="c">x</p>',
    ],
    [
      'inline SVG drawing with same-document references',
      '<svg viewBox="0 0 10 10"><defs><linearGradient id="g"><stop offset="0" stop-color="red"></stop></linearGradient></defs><path d="M0 0L1 1" fill="url(#g)" stroke-width="2"></path><use href="#g"></use></svg>',
    ],
  ])('%s', (_name, html) => {
    expect(sanitizeHtml(html)).toBe(html);
  });

  it('exactly the renderer data- attributes, with the values it writes', () => {
    const values: Record<string, string> = {
      'data-source-start': '3',
      'data-source-end': '12',
      'data-checkbox-index': '0',
      'data-diagram-hash': 'f'.repeat(64),
      'data-diagram-type': 'plantuml',
      'data-render-state': 'auth-required',
      'data-cm': 'cell-1',
      'data-type': 'mermaid',
    };
    expect(Object.keys(values).sort()).toEqual(
      [...KEPT_DATA_ATTRIBUTES].sort(),
    );
    const attrs = Object.entries(values)
      .map(([name, value]) => `${name}="${value}"`)
      .join(' ');
    expect(sanitizeHtml(`<div ${attrs}></div>`)).toBe(`<div ${attrs}></div>`);
  });
});

describe('sanitizeSvg', () => {
  it('sanitizes an SVG document and keeps it well-formed XML', () => {
    const svg = sanitizeSvg(
      '<?xml version="1.0"?><!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1 1" onload="alert(1)"><script>alert(2)</script><a xlink:href="https://x"><text>a&nbsp;b &lt; c</text></a><style><![CDATA[ .a > b {fill:red} ]]></style></svg>',
    );
    expect(svg).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1 1"><a xlink:href="https://x"><text>a b &lt; c</text></a><style> .a &gt; b {fill:red} </style></svg>',
    );
  });

  it('is empty without an svg element', () => {
    expect(sanitizeSvg('<p>not an svg</p>')).toBe('');
    expect(sanitizeSvg('')).toBe('');
  });
});
