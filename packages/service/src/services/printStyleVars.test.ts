/**
 * #418: the names and values a print style can read: front matter keys as
 * `--fm-*` names, CSS string escaping, and the order of the titles.
 *
 * @packageDocumentation
 */
import { describe, expect, it } from 'vitest';

import { parseFrontMatter } from './frontMatter.js';
import { cssString, frontMatterValues, printTitles } from './printStyleVars.js';

/** The values of a document with this front matter, as name to text. */
const valuesOf = (yaml: string) =>
  Object.fromEntries(
    frontMatterValues(
      parseFrontMatter(`---\n${yaml}\n---\n`).frontMatter.data,
    ).map(({ name, text }) => [name, text]),
  );

describe('frontMatterValues', () => {
  it('has nothing without front matter', () => {
    expect(frontMatterValues(null)).toEqual([]);
  });

  it('gives scalars as text', () => {
    expect(
      valuesOf(
        'title: "A \\"b\\""\nn: 1.5\ndraft: true\nempty:\ndate: 2026-12-25',
      ),
    ).toEqual({
      title: 'A "b"',
      n: '1.5',
      draft: 'true',
      empty: '',
      date: '2026-12-25',
    });
  });

  it('gives a mapping as JSON and key by key, and a list as JSON only', () => {
    expect(
      valuesOf(
        'jeeves:\n  print: jgs\n  printTitle: Short\n  a:\n    b: 1\ntags: [x, {y: 2}]',
      ),
    ).toEqual({
      jeeves: '{"print":"jgs","printTitle":"Short","a":{"b":1}}',
      'jeeves-print': 'jgs',
      'jeeves-printtitle': 'Short',
      'jeeves-a': '{"b":1}',
      'jeeves-a-b': '1',
      tags: '["x",{"y":2}]',
    });
  });

  it('keeps only a-z, 0-9 and - in names, and skips a key with none', () => {
    expect(
      valuesOf('Short_Title 2: a\n"client-Name": b\n名前: c\n"__": {d: 1}'),
    ).toEqual({ shorttitle2: 'a', 'client-name': 'b' });
  });

  it('gives a name to the first key that comes to it', () => {
    expect(valuesOf('Due Date: a\nduedate: b\na:\n  b: c\na-b: d')).toEqual({
      duedate: 'a',
      a: '{"b":"c"}',
      'a-b': 'c',
    });
  });

  it('skips a value that holds itself, and keeps one used twice', () => {
    expect(
      valuesOf('loop: &l\n  self: *l\nx: &x {n: 1}\ny: {p: *x, q: *x}'),
    ).toMatchObject({ 'x-n': '1', y: '{"p":{"n":1},"q":{"n":1}}' });
    expect(valuesOf('loop: &l\n  self: *l')).toEqual({});
  });
});

describe('cssString', () => {
  it.each([
    ['plain', '"plain"'],
    ['', '""'],
    ['say "hi"', '"say \\"hi\\""'],
    ['C:\\a', '"C:\\\\a"'],
    ['a\nb\r\nc\rd\fe', '"a\\a b\\a c\\a d\\a e"'],
    ['a\0b', '"a\\fffd b"'],
    ["naïve 名 — '", '"naïve 名 — \'"'],
  ])('escapes %j', (text, css) => {
    expect(cssString(text)).toBe(css);
  });
});

describe('printTitles', () => {
  it.each([
    ['front matter title', { title: ' Report ' }, 'Heading', 'Report'],
    ['a number as title', { title: 2026 }, 'Heading', '2026'],
    ['first H1 for a blank title', { title: '  ' }, 'Heading', 'Heading'],
    ['first H1 for a list title', { title: ['x'] }, 'Heading', 'Heading'],
    ['first H1 on one line', null, '\n  A\n  heading ', 'A heading'],
    ['file name for an empty H1', null, ' ', 'my.notes'],
    ['file name', {}, null, 'my.notes'],
  ])('uses the %s', (_name, data, heading, expected) => {
    expect(printTitles(data, heading, 'my.notes.md')).toEqual({
      document: expected,
      header: expected,
    });
  });

  it('puts jeeves.printTitle in the header only', () => {
    expect(
      printTitles(
        { title: 'Long title', jeeves: { printTitle: 'Short' } },
        null,
        'a.md',
      ),
    ).toEqual({ document: 'Long title', header: 'Short' });
  });

  it.each([{ jeeves: 'x' }, { jeeves: { printTitle: '' } }])(
    'ignores an unusable printTitle: %j',
    (data) => {
      expect(printTitles(data, 'H', 'a.md').header).toBe('H');
    },
  );
});
