import { describe, expect, it } from 'vitest';

import { repositoryName } from './place.js';

describe('repositoryName', () => {
  it.each([
    'https://github.com/acme/app.git',
    'https://github.com/acme/app/',
    'https://ann:secret@GitHub.com/acme/app',
    'ssh://git@github.com:22/acme/app.git',
    'git@github.com:acme/app.git',
    'github.com:/acme/app',
  ])(
    'is the same for every clone: %s',
    {
      meta: {
        harm: 'secrets',
        catches:
          "A password in the repository's address is sent to the instance as part of the project's name.",
      },
    },
    (address) => {
      expect(repositoryName(address)).toBe('github.com/acme/app');
    },
  );

  it(
    'leaves a password out also of an address that is not valid',
    {
      meta: {
        harm: 'secrets',
        catches:
          "A password in an address that does not parse is sent to the instance as part of the project's name.",
      },
    },
    () => {
      const address = 'https://ann:p#s@s@github.com/acme/app.git';
      expect(repositoryName(address)).toBe('github.com/acme/app');
    },
  );
});
