import { describe, expect, it } from 'vitest';

import nodeCloud from '../../content/hooks/node-cloud.md';
import nodeLocal from '../../content/hooks/node-local.md';
import { templateFiles } from '../test/templateFiles.js';
import { fill, quote, type TemplateName, TEMPLATES } from './text.js';

describe('fill', () => {
  it('fills every name and trims the text', () => {
    expect(fill('thread', { thread: 'abc' })).toBe(
      TEMPLATES.thread.trim().replace('{{thread}}', 'abc'),
    );
  });

  it('leaves a name without a value as it is', () => {
    expect(fill('thread', {})).toContain('{{thread}}');
  });

  it.each(Object.keys(TEMPLATES) as TemplateName[])(
    'has a template %s with no stray braces once its names are filled',
    (name) => {
      const names = [...TEMPLATES[name].matchAll(/\{\{(\w+)\}\}/g)].map(
        (m) => m[1],
      );
      const filled = fill(name, Object.fromEntries(names.map((n) => [n, 'x'])));
      expect(names.length).toBeGreaterThan(0);
      expect(filled).not.toMatch(/[{}]/);
    },
  );
});

describe('the templates', () => {
  it('are the files of content/hooks/ by name', async () => {
    // The Node check imports the last two itself.
    expect({ ...TEMPLATES, nodeCloud, nodeLocal }).toEqual(
      await templateFiles('hooks'),
    );
  });
});

describe('quote', () => {
  it('prefixes each line, blank lines included', () => {
    expect(quote('one\n\ntwo\r\nthree\n')).toBe('> one\n>\n> two\n> three');
  });
});
