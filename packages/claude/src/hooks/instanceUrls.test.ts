import { describe, expect, it } from 'vitest';

import { INSTANCE } from '../test/hookPlugin.js';
import {
  browsePathOf,
  instanceUrls,
  isDownload,
  isSignedLink,
} from './instanceUrls.js';

const hrefs = (text: string) =>
  instanceUrls(text, INSTANCE).map((url) => url.href);

describe('instanceUrls', () => {
  it('finds the instance URLs in text, in order, and leaves out other hosts', () => {
    expect(
      hrefs(
        'see https://jeeves.example.com/browse/j/a.md, then https://other.example.com/x and (HTTPS://JEEVES.EXAMPLE.COM/browse/j/b.md).',
      ),
    ).toEqual([
      'https://jeeves.example.com/browse/j/a.md',
      'https://jeeves.example.com/browse/j/b.md',
    ]);
  });

  it.each([
    ['"https://jeeves.example.com/a"', 'https://jeeves.example.com/a'],
    ['<https://jeeves.example.com/a>', 'https://jeeves.example.com/a'],
    ['https://jeeves.example.com/a?!', 'https://jeeves.example.com/a'],
  ])('stops at quotes, brackets and trailing punctuation: %s', (text, href) => {
    expect(hrefs(text)).toEqual([href]);
  });

  it('leaves out a URL it cannot parse, and text without one', () => {
    expect(hrefs('https://jeeves.example.com:99999/a')).toEqual([]);
    expect(hrefs('no links here')).toEqual([]);
  });

  it('matches an instance host written in capitals', () => {
    expect(
      instanceUrls('https://jeeves.example.com/a', {
        ...INSTANCE,
        publicHost: 'Jeeves.Example.com',
      }),
    ).toHaveLength(1);
  });

  it('compares the host with its port', () => {
    expect(hrefs('https://jeeves.example.com:8443/a')).toEqual([]);
  });
});

describe('isSignedLink', () => {
  it.each([
    ['/api/raw/j/a.pdf?k=abc&download=1', true],
    ['/api/upload/j/a.pdf?k=abc', true],
    ['/jeeves-tools/jeeves-tools-0.13.0.tgz?k=abc&exp=1', true],
    ['/jeeves-tools/jeeves-tools.tgz', false],
    ['/api/raw/j/a.pdf?k=', false],
    ['/api/raw/j/a.pdf', false],
    ['/browse/j/a.pdf?k=abc', false],
  ])('%s: %s', (path, signed) => {
    expect(isSignedLink(new URL(path, INSTANCE.publicUrl))).toBe(signed);
  });
});

describe('isDownload', () => {
  it.each([
    ['/api/raw/j/a.pdf', true],
    ['/api/export/j/a.md?format=docx', true],
    ['/api/mermaid-export/j/a.mmd?format=png', true],
    ['/api/plantuml-export/j/a.puml', true],
    ['/jeeves-tools/jeeves-tools.tgz', true],
    ['/api/export-cache/j/a.md', false],
    ['/api/upload/j/a.pdf', false],
    ['/api/file/j/a.md', false],
    ['/browse/api/raw/a.md', false],
  ])('%s: %s', (path, download) => {
    expect(isDownload(new URL(path, INSTANCE.publicUrl))).toBe(download);
  });
});

describe('browsePathOf', () => {
  it.each([
    ['/browse/j/specs/a%20b.md', 'j/specs/a b.md'],
    ['/browse/j/specs/', 'j/specs'],
    ['/api/raw/j/a.pdf?k=x', 'j/a.pdf'],
    ['/browse/j/100%', 'j/100%'],
    ['/browse/', null],
    ['/status', null],
  ])('%s: %s', (path, browsePath) => {
    expect(browsePathOf(new URL(path, INSTANCE.publicUrl))).toBe(browsePath);
  });
});
