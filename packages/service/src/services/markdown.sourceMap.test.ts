// @vitest-environment happy-dom
/**
 * Source mapping of rendered Markdown: block elements carry the source
 * lines they came from, raw HTML blocks included (#324).
 */

import { describe, expect, it } from 'vitest';

import { parseMarkdown } from './markdown.js';

describe('source mapping', () => {
  it('adds data-source-start and data-source-end to block elements', () => {
    const md = '# Title\n\nA paragraph.';
    const { html } = parseMarkdown(md);
    // Heading at line 1
    expect(html).toMatch(/h1[^>]*data-source-start="1"/);
    expect(html).toMatch(/h1[^>]*data-source-end="1"/);
    // Paragraph at line 3
    expect(html).toMatch(/p[^>]*data-source-start="3"/);
    expect(html).toMatch(/p[^>]*data-source-end="3"/);
  });

  it('adjusts source mapping for frontmatter offset', () => {
    const md = '---\nkey: val\n---\n# Title\n\nA paragraph.';
    const { html } = parseMarkdown(md);
    // Frontmatter is 3 lines (---, key: val, ---\n).
    // frontmatterLineCount = match[0].split('\n').length - 1 = 3
    // Title: token.map[0]=0, start = 0+1+3 = 4
    expect(html).toMatch(/h1[^>]*data-source-start="4"/);
    expect(html).toMatch(/h1[^>]*data-source-end="4"/);
    // Paragraph: token.map[0]=2, start = 2+1+3 = 6
    expect(html).toMatch(/p[^>]*data-source-start="6"/);
    expect(html).toMatch(/p[^>]*data-source-end="6"/);
  });

  it('maps nested blocks (blockquote > paragraph)', () => {
    const md = '> A quoted\n> paragraph';
    const { html } = parseMarkdown(md);
    // Blockquote wraps lines 1-2
    expect(html).toMatch(/blockquote[^>]*data-source-start="1"/);
    expect(html).toMatch(/blockquote[^>]*data-source-end="2"/);
    // Paragraph inside blockquote also gets source mapping
    expect(html).toMatch(/p[^>]*data-source-start="1"/);
    expect(html).toMatch(/p[^>]*data-source-end="2"/);
  });

  it('maps list items with inner paragraphs', () => {
    const md = '- Item one\n- Item two';
    const { html } = parseMarkdown(md);
    // Whole list spans lines 1-2
    expect(html).toMatch(/ul[^>]*data-source-start="1"/);
    expect(html).toMatch(/ul[^>]*data-source-end="2"/);
    // Individual list items
    expect(html).toMatch(/li[^>]*data-source-start="1"/);
    expect(html).toMatch(/li[^>]*data-source-end="1"/);
  });

  it('maps fenced code blocks', () => {
    const md = '```js\nconsole.log("hi");\n```';
    const { html } = parseMarkdown(md);
    expect(html).toMatch(/pre[^>]*data-source-start="1"/);
    expect(html).toMatch(/pre[^>]*data-source-end="3"/);
  });

  it('maps diagram placeholders with source attributes', () => {
    const md = '```mermaid\ngraph TD;\nA-->B;\n```';
    const { html } = parseMarkdown(md);
    expect(html).toMatch(/div[^>]*data-source-start="1"/);
    expect(html).toMatch(/div[^>]*data-source-end="4"/);
    expect(html).toContain('embedded-diagram-lazy');
  });

  it('maps tables', () => {
    const md = '| A | B |\n|---|---|\n| 1 | 2 |';
    const { html } = parseMarkdown(md);
    expect(html).toMatch(/table[^>]*data-source-start="1"/);
    expect(html).toMatch(/table[^>]*data-source-end="3"/);
  });

  it('maps hr elements', () => {
    const md = 'Above\n\n---\n\nBelow';
    const { html } = parseMarkdown(md);
    expect(html).toMatch(/hr[^>]*data-source-start="3"/);
    expect(html).toMatch(/hr[^>]*data-source-end="3"/);
  });
});

describe('html blocks that open with a closing tag (#324)', () => {
  /** The DOM a browser builds from rendered HTML. */
  const dom = (html: string) => {
    const host = document.createElement('div');
    host.innerHTML = html;
    return host;
  };

  it('keeps the closing tag closing its own element, so side-by-side cells stay apart', () => {
    const md = [
      '<div class="row"><div class="k">',
      '',
      '#### Label',
      '',
      '</div><div class="v">',
      '',
      'Body text',
      '',
      '</div></div>',
    ].join('\n');
    const host = dom(parseMarkdown(md).html);
    expect(host.querySelector('.k h4')?.textContent).toContain('Label');
    expect(host.querySelector('.v p')?.textContent).toBe('Body text');
    expect(host.querySelector('.k p')).toBeNull();
    expect(host.querySelector('.row > .v')).not.toBeNull();
  });

  it('never wraps a block in an element: no empty div from a lone closing tag or a comment', () => {
    const md = '<div class="blog">\n\nText\n\n</div>\n\n<!-- note -->\n';
    const { html } = parseMarkdown(md);
    expect(html).not.toMatch(
      /<div data-source-start="\d+" data-source-end="\d+"><\/div>/,
    );
    expect(html).toContain('<!-- note -->\n');
    expect(dom(html).querySelectorAll('div:empty')).toHaveLength(0);
  });

  it('still maps a block that opens with an element', () => {
    const { html } = parseMarkdown('<section class="s">\n\nx\n\n</section>');
    expect(html).toContain(
      '<section data-source-start="1" data-source-end="1" class="s">',
    );
  });
});
