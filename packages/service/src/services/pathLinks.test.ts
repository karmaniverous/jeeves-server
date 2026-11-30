/**
 * Filesystem path links (#293): paths that exist under a root link to their
 * browse URL; code, raw HTML and existing links are never touched.
 */

import fs from 'node:fs';

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from 'vitest';

import { getRoots } from '../util/platform.js';
import { parseMarkdown } from './markdown.js';

const existing = new Set(['/srv/docs/a.md', '/home/me/b.md', '/etc/hosts']);
let exists: MockInstance<typeof fs.existsSync>;
beforeEach(() => {
  exists = vi
    .spyOn(fs, 'existsSync')
    .mockImplementation((p) => existing.has(String(p)));
});
afterEach(() => {
  exists.mockRestore();
});

const DOCS = { docs: '/srv/docs' };
const linux = (md: string, roots: Record<string, string> | 'default' = DOCS) =>
  parseMarkdown(md, {
    linkPathRoots: getRoots(roots === 'default' ? undefined : roots, 'linux'),
    platform: 'linux',
  }).html;

describe('filesystem path links follow the roots (#293)', () => {
  it('links a path under a configured root by its root id', () => {
    expect(linux('See /srv/docs/a.md now')).toContain(
      '<a href="/browse/docs/a.md">/srv/docs/a.md</a>',
    );
  });

  it('links a path that opens a line, but not one glued to other text', () => {
    expect(linux('first\n/srv/docs/a.md')).toContain(
      '<a href="/browse/docs/a.md">',
    );
    expect(linux('x*y*/srv/docs/a.md')).not.toContain('<a ');
  });

  it('links nothing outside the configured roots, or that does not exist', () => {
    const html = linux('See /etc/hosts and /srv/docs/missing.md');
    expect(html).not.toContain('<a ');
  });

  it('does not stat a path outside the roots', () => {
    linux('See /etc/hosts');
    expect(exists).not.toHaveBeenCalled();
  });

  it('links nothing templated', () => {
    existing.add('/srv/docs/{name}.md');
    try {
      expect(linux('See /srv/docs/{name}.md')).not.toContain('<a ');
    } finally {
      existing.delete('/srv/docs/{name}.md');
    }
  });

  it('encodes the href', () => {
    existing.add('/srv/docs/x#y?.md');
    try {
      expect(linux('See /srv/docs/x#y?.md')).toContain(
        '<a href="/browse/docs/x%23y%3F.md">/srv/docs/x#y?.md</a>',
      );
    } finally {
      existing.delete('/srv/docs/x#y?.md');
    }
  });

  it('links under the default root with its id, a URL the routes resolve', () => {
    expect(linux('Open /home/me/b.md', 'default')).toContain(
      '<a href="/browse/root/home/me/b.md">',
    );
  });

  it.each([
    ['a backtick fence', '```\nls /srv/docs/a.md\n```'],
    ['a tilde fence', '~~~\nls /srv/docs/a.md\n~~~'],
    ['an indented code block', 'Intro\n\n    ls /srv/docs/a.md\n'],
    ['inline code', 'Run `ls /srv/docs/a.md` now'],
    ['raw HTML link text', 'See <a href="http://y">/srv/docs/a.md</a>'],
  ])('never links inside %s', (_where, md) => {
    expect(linux(md)).not.toContain('/browse/');
  });

  it('never nests a link inside an existing one', () => {
    const html = linux('[see /srv/docs/a.md](http://y) and /srv/docs/a.md');
    expect(html.match(/<a /g)).toHaveLength(2);
    expect(html).toContain('<a href="http://y">see /srv/docs/a.md</a>');
    expect(html).toContain('and <a href="/browse/docs/a.md">');
  });

  it('links nothing without roots', () => {
    expect(parseMarkdown('Open /home/me/b.md').html).not.toContain('<a ');
  });

  it('links a Windows drive path, whatever precedes it', () => {
    exists.mockReturnValue(true);
    expect(
      parseMarkdown('Open C:\\docs\\a.md', { platform: 'win32' }).html,
    ).not.toContain('<a ');
    expect(
      parseMarkdown('Open(C:\\docs\\a.md', {
        platform: 'win32',
        linkPathRoots: [],
      }).html,
    ).toContain('<a href="/browse/c/docs/a.md">C:\\docs\\a.md</a>');
  });
});
