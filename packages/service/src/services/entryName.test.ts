/**
 * The service's name check: core's rule (`entryNameProblem`, tested in
 * core) with `:` refused on Windows, refused as 400 `SERVER_INVALID_PATH`.
 */

import { describe, expect, it } from 'vitest';

import { entryNameProblem, requireEntryName } from './entryName.js';

describe('entryNameProblem', () => {
  it('refuses a colon (an NTFS stream) on Windows only', () => {
    expect(entryNameProblem('x:y', 'win32')).toBe('contains a colon');
    expect(entryNameProblem('x:y', 'linux')).toBeNull();
  });
});

describe('requireEntryName', () => {
  it.each(['CON', 'CONIN$'])(
    'throws SERVER_INVALID_PATH naming the problem: %s',
    (name) => {
      expect(() => {
        requireEntryName(name, 'linux');
      }).toThrow(`Name "${name}" is a reserved device name`);
    },
  );

  it('passes an allowed name', () => {
    expect(() => {
      requireEntryName('ok.md', 'linux');
    }).not.toThrow();
  });
});
