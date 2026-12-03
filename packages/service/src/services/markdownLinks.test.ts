/**
 * Where a Markdown document's links lead (Decision 75): `writtenLinks` finds the links the web view renders (Markdown links, autolinks, raw HTML anchors, filesystem paths under a root) as written, outside front matter and code, once each; `linkTarget` resolves each as a browser does on the document's page, keeping only links to a path on this server.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { linkTarget, writtenLinks } from './markdownLinks.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md-links-'));
fs.writeFileSync(path.join(dir, 'a.md'), '# A\n');
afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

/** The links as written. */
const writtenOf = (links: { written: string }[]) => links.map((l) => l.written);

describe('writtenLinks', () => {
  it('finds Markdown links, autolinks and raw HTML anchors, once each, in order', () => {
    const md = [
      '[one](one.md) <https://example.com/x> [again](one.md)',
      '',
      '<a href="two.md">two</a>',
      '',
      '<div><a href="three.md">three</a></div>',
      '',
    ].join('\n');
    expect(
      writtenOf(writtenLinks(md, { linkPathRoots: [], platform: 'linux' })),
    ).toEqual(['one.md', 'https://example.com/x', 'two.md', 'three.md']);
  });

  it('skips front matter and code', () => {
    const md =
      '---\nlink: "[x](front.md)"\n---\n\n`[y](inline.md)`\n\n```\n[z](fenced.md)\n```\n\n[w](real.md)\n';
    expect(
      writtenOf(writtenLinks(md, { linkPathRoots: [], platform: 'linux' })),
    ).toEqual(['real.md']);
  });

  it('gives a filesystem path link as written, as the web view links it', () => {
    const file = path.join(dir, 'a.md');
    // As fileRender.ts renders them: Windows maps drive letters itself.
    const options =
      process.platform === 'win32'
        ? { linkPathRoots: [], platform: 'win32' as const }
        : {
            linkPathRoots: [{ id: 'docs', fsPath: dir, label: 'docs' }],
            platform: 'linux' as const,
          };
    const [link] = writtenLinks(`See ${file} here.\n`, options);
    expect(link.written).toBe(file);
    // The page the web view links the path to, never the path itself.
    expect(link.href).toMatch(/^\/browse\//);
    expect(link.href.endsWith('/a.md')).toBe(true);
  });
});

describe('linkTarget', () => {
  const doc = 'j/notes/today.md';

  it.each([
    ['plan.md', '/j/notes/plan.md'],
    ['../design/api.md', '/j/design/api.md'],
    ['./sub%20dir/a.md', '/j/notes/sub dir/a.md'],
    ['/browse/k/x.md', '/k/x.md'],
    ['/api/raw/j/img.png', '/j/img.png'],
    ['plan.md?raw=1#part', '/j/notes/plan.md'],
    ['sub/', '/j/notes/sub'],
    ['https://wire.test/browse/j/x.md', '/j/x.md'],
  ])('resolves %s to %s', (href, target) => {
    expect(linkTarget(href, doc, 'https://wire.test')).toBe(target);
  });

  it.each([
    ['an anchor', '#top'],
    ['another server', 'https://example.com/browse/j/x.md'],
    ['this server without a known origin', 'https://wire.test/browse/j/x.md'],
    ['a route that is no path', '/api/file/j/x.md'],
    ['a mail link', 'mailto:someone@example.com'],
    ['a link that is no URL', 'http://[bad'],
    ['a path above the roots', '../../../../etc/passwd'],
    ['an encoded traversal', '/browse/j/%2E%2E/%2E%2E/etc'],
    ['an encoded slash traversal', '/browse/j/..%2F..%2Fetc'],
    ['an encoded backslash traversal', '/browse/j/..%5C..%5Cetc'],
    ['the browse root', '/browse/'],
    ['a bad escape', '/browse/j/%E0%A4%A'],
  ])('leaves out %s', (_name, href) => {
    expect(
      linkTarget(
        href,
        doc,
        _name.includes('without') ? null : 'https://wire.test',
      ),
    ).toBeNull();
  });
});
