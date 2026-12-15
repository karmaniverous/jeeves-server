import { describe, expect, it } from 'vitest';

import { decideShare, isListedProject } from './gate.js';

describe('isListedProject', () => {
  it.each([
    ['the folder itself', '/home/ann/work', ['/home/ann/work']],
    ['a folder inside it', '/home/ann/work/app/src', ['/home/ann/work']],
    ['a trailing slash on the entry', '/home/ann/work', ['/home/ann/work/']],
    ['one folder name by *', '/home/ann/work/app', ['/home/ann/*/app']],
    ['inside a * match', '/home/ann/work/app/src', ['/home/ann/*']],
    ['any depth by **', '/home/ann/a/b/c/app', ['/home/ann/**/app']],
    ['any entry of several', '/srv/x', ['/home/ann', '/srv']],
    ['the root', '/anything/at/all', ['/']],
  ])('lists %s', (_, cwd, entries) => {
    expect(isListedProject(cwd, entries, 'linux')).toBe(true);
  });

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
  ])('does not list %s', (_, cwd, entries) => {
    expect(isListedProject(cwd, entries, 'linux')).toBe(false);
  });

  it('compares with forward slashes, and without case only on Windows', () => {
    expect(
      isListedProject(
        'C:\\Users\\Ann\\Work\\app',
        ['c:/users/ann/work'],
        'win32',
      ),
    ).toBe(true);
    expect(isListedProject('C:\\', ['C:\\'], 'win32')).toBe(true);
    expect(isListedProject('/home/Ann/work', ['/home/ann/work'], 'linux')).toBe(
      false,
    );
  });
});

describe('decideShare', () => {
  it('needs sharing on and the project listed', () => {
    const settings = (shareTranscripts: boolean) => ({
      shareTranscripts,
      transcriptProjects: ['/home/ann/work'],
    });
    expect(decideShare(settings(true), '/home/ann/work', 'linux')).toBe(true);
    expect(decideShare(settings(false), '/home/ann/work', 'linux')).toBe(false);
    expect(decideShare(settings(true), '/elsewhere', 'linux')).toBe(false);
  });
});
