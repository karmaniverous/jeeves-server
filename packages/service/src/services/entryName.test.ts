/**
 * Names a file or folder operation may give an entry (next-file-operations.md, Refused): separators, `.` and `..`, Windows device names with or without an extension, control characters, a trailing dot or space, and on Windows a colon.
 */

import { describe, expect, it } from 'vitest';

import { entryNameProblem, requireEntryName } from './entryName.js';

describe('entryNameProblem', () => {
  it.each([
    ['', 'is empty'],
    ['a/b', 'contains a path separator'],
    ['a\\b', 'contains a path separator'],
    ['.', 'is . or ..'],
    ['..', 'is . or ..'],
    ['tab\there', 'contains a control character'],
    ['nul\u0000', 'contains a control character'],
    ['del\u007f', 'contains a control character'],
    ['name.', 'ends with a dot or a space'],
    ['name ', 'ends with a dot or a space'],
    ['CON', 'is a reserved device name'],
    ['con.txt', 'is a reserved device name'],
    ['Com1', 'is a reserved device name'],
    ['LPT9.md', 'is a reserved device name'],
    ['AUX', 'is a reserved device name'],
  ])('refuses %j: %s', (name, problem) => {
    expect(entryNameProblem(name, 'linux')).toBe(problem);
  });

  it.each([
    'notes.md',
    '.hidden',
    'console.md',
    'CONFIG',
    'com10',
    'a b',
    'naïve',
    'x:y',
    '...md',
  ])('allows %j on Linux', (name) => {
    expect(entryNameProblem(name, 'linux')).toBeNull();
  });

  it('refuses a colon (an NTFS stream) on Windows only', () => {
    expect(entryNameProblem('x:y', 'win32')).toBe('contains a colon');
    expect(entryNameProblem('x:y', 'linux')).toBeNull();
  });
});

describe('requireEntryName', () => {
  it('throws SERVER_INVALID_PATH naming the problem', () => {
    expect(() => {
      requireEntryName('CON', 'linux');
    }).toThrow('Name "CON" is a reserved device name');
  });

  it('passes an allowed name', () => {
    expect(() => {
      requireEntryName('ok.md', 'linux');
    }).not.toThrow();
  });
});
