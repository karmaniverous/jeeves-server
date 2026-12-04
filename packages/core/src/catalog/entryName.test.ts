/**
 * Names a file or folder operation may give an entry (next-file-operations.md, Refused): separators, `.` and `..`, Windows device names with or without an extension (`CONIN$` and `CONOUT$` from T30, #351 finding 12), control characters, a trailing dot or space, and on Windows a colon. The service and the web client check by this one rule.
 */

import { describe, expect, it } from 'vitest';

import { entryNameProblem } from './entryName.js';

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
    ['CONIN$', 'is a reserved device name'],
    ['conout$', 'is a reserved device name'],
    ['CONOUT$.txt', 'is a reserved device name'],
  ])('refuses %j: %s', (name, problem) => {
    expect(entryNameProblem(name)).toBe(problem);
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
    'CONIN',
    'conin$x',
  ])('allows %j on Linux', (name) => {
    expect(entryNameProblem(name)).toBeNull();
  });

  it('refuses a colon (an NTFS stream) on Windows only', () => {
    expect(entryNameProblem('x:y', true)).toBe('contains a colon');
    expect(entryNameProblem('x:y', false)).toBeNull();
  });
});
