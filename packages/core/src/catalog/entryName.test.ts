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
  ])(
    'refuses %j: %s',
    {
      meta: {
        harm: 'access',
        catches:
          "A new file's name with .. or a slash in it reaches a folder that the caller may not write to.",
      },
    },
    (name, problem) => {
      expect(entryNameProblem(name)).toBe(problem);
    },
  );

  it(
    'refuses a colon (an NTFS stream) on Windows only',
    {
      meta: {
        harm: 'access',
        catches:
          'On Windows a name with a colon hides content in a stream of another file.',
      },
    },
    () => {
      expect(entryNameProblem('x:y', true)).toBe('contains a colon');
      expect(entryNameProblem('x:y', false)).toBeNull();
    },
  );
});
