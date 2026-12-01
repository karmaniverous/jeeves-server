import { describe, expect, it } from 'vitest';

import { diagramKey } from './diagramCache.js';
import { parseMarkdown } from './markdown.js';

describe('parseMarkdown', () => {
  it('decodes HTML entities in heading text for TOC', () => {
    const md = '# Hello &amp; "World"';
    const { headings } = parseMarkdown(md);
    expect(headings).toHaveLength(1);
    expect(headings[0].text).toBe('Hello & "World"');
  });

  it('strips HTML tags from heading text for TOC', () => {
    const md = '## A <em>bold</em> heading';
    const { headings } = parseMarkdown(md);
    expect(headings).toHaveLength(1);
    expect(headings[0].text).toBe('A bold heading');
  });

  it('decodes &#39; and &quot; entities in headings', () => {
    const md = '### It&#39;s a &quot;test&quot;';
    const { headings } = parseMarkdown(md);
    expect(headings).toHaveLength(1);
    expect(headings[0].text).toBe('It\'s a "test"');
  });

  it('generates correct slug for headings', () => {
    const md = '## Hello World!';
    const { headings } = parseMarkdown(md);
    expect(headings[0].slug).toBe('hello-world');
  });

  it('renders heading anchors with # link', () => {
    const md = '## My Heading';
    const { html } = parseMarkdown(md);
    expect(html).toContain('id="my-heading"');
    expect(html).toContain('href="#my-heading"');
    expect(html).toContain('class="anchor"');
    expect(html).toContain('#</a>');
  });

  it('deduplicates heading slugs', () => {
    const md = '## Foo\n\n## Foo\n\n## Foo';
    const { headings } = parseMarkdown(md);
    expect(headings[0].slug).toBe('foo');
    expect(headings[1].slug).toBe('foo-1');
    expect(headings[2].slug).toBe('foo-2');
  });
});

describe('parseMarkdown edge cases', () => {
  it('empty markdown input returns empty html and empty headings array', () => {
    const { html, headings } = parseMarkdown('');
    expect(html).toBe('');
    expect(headings).toEqual([]);
  });

  it('input with no frontmatter: no frontmatter block in output', () => {
    const md = '# Just a heading\n\nSome text.';
    const { html } = parseMarkdown(md);
    expect(html).not.toContain('frontmatter-block');
    expect(html).toContain('Just a heading');
  });

  it('CRLF frontmatter still works correctly', () => {
    const md = '---\r\ntitle: Hello\r\nauthor: Test\r\n---\r\n# Body';
    const { html, headings } = parseMarkdown(md);
    expect(html).toContain('frontmatter-block');
    expect(html).toContain('title: Hello');
    expect(headings).toHaveLength(1);
    expect(headings[0].text).toBe('Body');
  });
});

describe('GFM task-list checkbox indexing', () => {
  it('assigns sequential data-checkbox-index to checkboxes', () => {
    const md = '- [ ] first\n- [x] second\n- [ ] third';
    const { html } = parseMarkdown(md);
    expect(html).toContain('data-checkbox-index="0"');
    expect(html).toContain('data-checkbox-index="1"');
    expect(html).toContain('data-checkbox-index="2"');
  });

  it('indexes both checked and unchecked checkboxes', () => {
    const md = '- [x] done\n- [ ] todo';
    const { html } = parseMarkdown(md);
    // Checked checkbox has data-checkbox-index="0"
    expect(html).toMatch(/input[^>]*checked[^>]*data-checkbox-index="0"/);
    // Unchecked checkbox has data-checkbox-index="1"
    expect(html).toMatch(
      /input[^>]*type="checkbox"[^>]*data-checkbox-index="1"/,
    );
  });

  it('does not add index to non-checkbox inputs', () => {
    const md = '# Heading\n\nSome text\n\n- regular list item';
    const { html } = parseMarkdown(md);
    expect(html).not.toContain('data-checkbox-index');
  });

  it('handles empty task list', () => {
    const md = '# No tasks here';
    const { html } = parseMarkdown(md);
    expect(html).not.toContain('data-checkbox-index');
  });
});

describe('collapsible frontmatter', () => {
  function makeFrontmatter(lineCount: number): string {
    const lines = Array.from(
      { length: lineCount },
      (_, i) => `key${String(i)}: value${String(i)}`,
    );
    return `---\n${lines.join('\n')}\n---\n# Body`;
  }

  it('collapses frontmatter with >10 lines', () => {
    const md = makeFrontmatter(15);
    const { html } = parseMarkdown(md);
    expect(html).toContain('frontmatter-collapsible');
    expect(html).toContain('frontmatter-toggle');
    expect(html).toContain('Show all (15 lines)');
  });

  it('does not collapse frontmatter with ≤10 lines', () => {
    const md = makeFrontmatter(8);
    const { html } = parseMarkdown(md);
    expect(html).toContain('frontmatter-block');
    expect(html).not.toContain('frontmatter-collapsible');
    expect(html).not.toContain('frontmatter-toggle');
  });

  it('preview section contains only the first 10 lines', () => {
    const md = makeFrontmatter(20);
    const { html } = parseMarkdown(md);
    const previewMatch = html.match(
      /frontmatter-preview.*?<code[^>]*>([\s\S]*?)<\/code>/,
    );
    expect(previewMatch).not.toBeNull();
    const previewContent = previewMatch![1];
    const previewLines = previewContent.split('\n');
    expect(previewLines).toHaveLength(10);
    expect(previewLines[0]).toContain('key0');
    expect(previewLines[9]).toContain('key9');
  });

  it('does NOT collapse frontmatter with exactly 10 lines', () => {
    const md = makeFrontmatter(10);
    const { html } = parseMarkdown(md);
    expect(html).toContain('frontmatter-block');
    expect(html).not.toContain('frontmatter-collapsible');
  });

  it('collapses frontmatter with exactly 11 lines', () => {
    const md = makeFrontmatter(11);
    const { html } = parseMarkdown(md);
    expect(html).toContain('frontmatter-collapsible');
    expect(html).toContain('Show all (11 lines)');
  });
});

describe('code blocks', () => {
  it('renders fenced code with language class', () => {
    const md = '```python\nprint("hello")\n```';
    const { html } = parseMarkdown(md);
    expect(html).toContain('class="language-python"');
    expect(html).toContain('print("hello")');
  });

  it('escapes HTML in code blocks', () => {
    const md = '```\n<script>alert("xss")</script>\n```';
    const { html } = parseMarkdown(md);
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
  });

  it('renders mermaid blocks as diagram placeholders', () => {
    const md = '```mermaid\ngraph TD;\n```';
    const { html } = parseMarkdown(md);
    expect(html).toContain('embedded-diagram-lazy');
    expect(html).toContain('data-diagram-type="mermaid"');
  });

  it('renders plantuml blocks as diagram placeholders', () => {
    const md = '```plantuml\n@startuml\nAlice -> Bob\n@enduml\n```';
    const { html } = parseMarkdown(md);
    expect(html).toContain('embedded-diagram-lazy');
    expect(html).toContain('data-diagram-type="plantuml"');
  });

  it('renders puml blocks as diagram placeholders', () => {
    const md = '```puml\n@startuml\nAlice -> Bob\n@enduml\n```';
    const { html } = parseMarkdown(md);
    expect(html).toContain('embedded-diagram-lazy');
    expect(html).toContain('data-diagram-type="plantuml"');
  });
});

describe('embedded diagrams and the document folder (#287)', () => {
  it("registers an including PlantUML block under the document's folder", () => {
    const md = '```plantuml\n@startuml\n!include s.iuml\n@enduml\n```';
    const hashIn = (contextDir?: string) =>
      /data-diagram-hash="([a-f0-9]{64})"/.exec(
        parseMarkdown(md, { contextDir }).html,
      )?.[1];
    expect(hashIn('/docs/a')).not.toBe(hashIn('/docs/b'));
    expect(hashIn('/docs/a')).not.toBe(hashIn());
  });

  it("registers PlantUML under the caller's render policy, restricted when none is given", () => {
    const source = '@startuml\n!include s.iuml\n@enduml\n';
    const md = `\`\`\`plantuml\n${source}\`\`\``;
    const hashOf = (html: string) =>
      /data-diagram-hash="([a-f0-9]{64})"/.exec(html)?.[1];
    const key = (policy: 'restricted' | 'unrestricted') =>
      diagramKey('plantuml', source, '/docs/a', policy);
    expect(hashOf(parseMarkdown(md, { contextDir: '/docs/a' }).html)).toBe(
      key('restricted'),
    );
    expect(
      hashOf(
        parseMarkdown(md, {
          contextDir: '/docs/a',
          renderPolicy: 'unrestricted',
        }).html,
      ),
    ).toBe(key('unrestricted'));
  });
});
