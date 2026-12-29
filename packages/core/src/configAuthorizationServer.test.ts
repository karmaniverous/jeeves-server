import { describe, expect, it } from 'vitest';

import { jeevesConfigSchema } from './schema.js';

const base = {
  chromePath: 'chrome',
  auth: { modes: ['keys'], sessionSecret: 'secret' },
  keys: { primary: 'seed' },
  publicUrl: 'https://docs.example.com',
};

/** The parse of `base` with `extra` merged in. */
const parse = (extra: Record<string, unknown>) =>
  jeevesConfigSchema.safeParse({ ...base, ...extra });

/** The issues of `base` with `extra` merged in, as path and message. */
const issues = (extra: Record<string, unknown>) =>
  (parse(extra).error?.issues ?? []).map((i) => [i.path.join('.'), i.message]);

describe('authorizationServer', () => {
  it.each([
    'https://claude.ai',
    'https://claude.ai/',
    'https://claude.ai:443',
    'https://CLAUDE.AI/',
    'https://claude.ai/oauth/..',
  ])(
    'refuses the bare origin %s as a clients.allow entry: it would admit every client on the host',
    {
      meta: {
        harm: 'access',
        catches:
          'An entry without a path admits every app that is hosted there, not just the one meant.',
      },
    },
    (entry) => {
      expect(
        issues({ authorizationServer: { clients: { allow: [entry] } } }),
      ).toEqual([
        [
          'authorizationServer.clients.allow.0',
          'A clients.allow entry needs a path: a client_id URL, or a prefix ending in / (https://host/path/). A bare origin would admit every client document on that host',
        ],
      ]);
    },
  );
});
