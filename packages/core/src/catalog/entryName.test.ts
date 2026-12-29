import { describe, expect, it } from 'vitest';

import { entryNameProblem } from './entryName.js';

describe('entryNameProblem', () => {
  it.each([
    ['a/b', 'contains a path separator'],
    ['a\\b', 'contains a path separator'],
    ['..', 'is . or ..'],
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
