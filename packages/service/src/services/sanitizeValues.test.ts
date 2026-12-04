// @vitest-environment node
/**
 * The sanitizer checks values as well as names (Decision 54): a kept
 * `data-` attribute keeps only a value the renderer could have written (the
 * web client puts some of them into markup), a URL only one of the allowed
 * schemes, and a `<style>` element only CSS that loads nothing from another
 * origin and hides nothing behind escapes.
 */

import { describe, expect, it } from 'vitest';

import { sanitizeHtml } from './sanitize.js';

describe('kept data- attributes', () => {
  it.each([
    ['data-diagram-type', '<img src=x onerror=alert(1)>'],
    ['data-diagram-type', 'graphviz'],
    ['data-type', '"><script>alert(1)</script>'],
    ['data-diagram-hash', '../../raw/secret'],
    ['data-diagram-hash', 'abc'],
    // Valid until the end: the pattern is anchored at both (#351 finding 8).
    ['data-diagram-hash', `${'a'.repeat(64)}/../../raw/x`],
    ['data-diagram-hash', `${'a'.repeat(64)}"><img>`],
    // Values DOMPurify keeps by itself: only the pattern drops them.
    ['data-type', 'graphviz'],
    ['data-type', 'mermaid x'],
    ['data-source-start', '1x'],
    ['data-source-end', '-1'],
    ['data-checkbox-index', '0; drop'],
    ['data-render-state', 'pwned'],
    // Nothing writes data-cm (T10g): dropped whatever its value.
    ['data-cm', 'cell-1'],
  ])('drop %s="%s"', (name, value) => {
    const quoted = value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    expect(sanitizeHtml(`<div class="k" ${name}="${quoted}"></div>`)).toBe(
      '<div class="k"></div>',
    );
  });
});

describe('URL schemes', () => {
  it.each(['a1:x', 'ed2k://file', 'web+a1:x', 'x-1.2:y'])('drop %s', (url) => {
    expect(sanitizeHtml(`<a href="${url}">l</a>`)).toBe('<a>l</a>');
  });
});

describe('style elements', () => {
  it.each([
    ['@import', '<style>@import url(https://x/a.css);</style>'],
    ['@import of a string', '<style>@IMPORT "https://x/a.css";</style>'],
    [
      'attribute selectors that call home',
      '<style>a[href^="/browse/x?k=a"]{background:url(https://evil/a)}</style>',
    ],
    [
      'protocol-relative URLs',
      '<style>p{background:url( "//evil/a" )}</style>',
    ],
    [
      'image-set',
      '<style>p{background:image-set("https://x/a.png" 1x)}</style>',
    ],
    ['CSS escapes', '<style>p{b\\61 ckground:u\\72 l(https://x)}</style>'],
    [
      'a quoted URL holding a parenthesis',
      '<style>a[href*="k=a"]{background:url("https://evil.example/a)")}</style>',
    ],
    [
      'a quoted URL holding the other quote',
      `<style>p{background:url("https://evil.example/it's")}</style>`,
    ],
    [
      'a string left open to the end',
      "<style>p{background:url('https://evil.example/a</style>",
    ],
    [
      'a URL hidden from a naive scan by a quote in a comment',
      `<style>/* ' */ p{background:url(https://evil.example/a)}</style>`,
    ],
    [
      'a URL between comment markers inside strings',
      '<style>p{content:"/*"} p{background:url(https://evil.example/a)} p{content:"*/"}</style>',
    ],
    [
      'a string a line break ends',
      '<style>p{content:"a\n}p{background:url(https://evil.example/a)}</style>',
    ],
    [
      'a string a form feed ends',
      '<style>p{content:"x\f}a{background:url(https://evil.example/a)}</style>',
    ],
    [
      'a string a carriage return ends',
      '<style>p{content:"x\r}a{background:url(https://evil.example/a)}</style>',
    ],
    [
      'long whitespace before an unquoted URL',
      `<style>p{background:url(${' '.repeat(40)}https://evil.example/a)}</style>`,
    ],
    [
      'an unquoted URL left open to the end',
      '<style>p{background:url(https://evil.example/a</style>',
    ],
    [
      'a scheme without slashes',
      '<style>p{background:url(http:evil.example/a)}</style>',
    ],
    [
      'an absolute URL in any string',
      '<style>p{background:src("https://evil.example/a")}</style>',
    ],
  ])('drop one with %s', (_name, html) => {
    expect(sanitizeHtml(`${html}<p>x</p>`)).toBe('<p>x</p>');
  });

  it.each([
    ['plain rules', '<style>p{color:red}</style>'],
    [
      'same-document and data: URLs (Mermaid)',
      '<svg><style>.a{filter:url(#f)} @font-face{src:url("data:font/woff2;base64,AA")}</style></svg>',
    ],
    ['relative URLs', "<style>p{background:url('img/a.png')}</style>"],
    ['a comment left open to the end', '<style>p{color:red} /* note</style>'],
    [
      'comments and quotes in strings',
      `<style>/* it's */ p::before{content:"a) 'b'"}</style>`,
    ],
  ])('keep one with %s', (_name, html) => {
    expect(sanitizeHtml(html)).toBe(html);
  });
});

describe('attribute names that are Object members', () => {
  it.each(['constructor', '__proto__', 'tostring', 'hasownproperty'])(
    'drop %s without failing',
    (name) => {
      expect(sanitizeHtml(`<p ${name}="x">a</p>`)).toBe('<p>a</p>');
    },
  );
});
