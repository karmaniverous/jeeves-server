import { describe, expect, it } from 'vitest';

import { isListedProject } from './gate.js';

describe('isListedProject', () => {
  it.each([
    [
      'a sibling with the same prefix',
      '/home/ann/workshop',
      ['/home/ann/work'],
    ],
    ['a parent', '/home/ann', ['/home/ann/work']],
    ['* across folders', '/home/ann/a/b/app', ['/home/ann/*/app']],
    [
      'a regular expression character taken literally',
      '/home/annXwork',
      ['/home/ann.work'],
    ],
    ['no entries', '/home/ann/work', []],
  ])(
    'does not list %s',
    {
      meta: {
        harm: 'access',
        catches:
          'A folder that the person did not list is treated as listed, so its conversations are sent.',
      },
    },
    (_, cwd, entries) => {
      expect(isListedProject(cwd, entries, 'linux')).toBe(false);
    },
  );
});
