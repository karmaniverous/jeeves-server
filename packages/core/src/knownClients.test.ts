import { describe, expect, it } from 'vitest';

import { KNOWN_CLIENTS, knownClientSchema } from './knownClients.js';

describe('KNOWN_CLIENTS', () => {
  it.each([
    ['not a URL', 'claude'],
    ['a prefix (Decision 164)', 'https://chatgpt.com/oauth/'],
    ['a prefix written with a dot segment', 'https://chatgpt.com/oauth/.'],
    ['a prefix written with an encoded dot', 'https://chatgpt.com/oauth/%2e'],
    [
      'a prefix written with a parent segment',
      'https://chatgpt.com/oauth/x/..',
    ],
    ['a bare origin', 'https://claude.ai'],
    ['an http URL', 'http://claude.ai/oauth/client.json'],
  ])(
    'refuses a clientId that is %s',
    {
      meta: {
        harm: 'access',
        catches:
          'A known app given as a prefix admits every app that is hosted there.',
      },
    },
    (_name, clientId) => {
      expect(
        knownClientSchema.safeParse({ ...KNOWN_CLIENTS[0], clientId }).success,
      ).toBe(false);
    },
  );
});
