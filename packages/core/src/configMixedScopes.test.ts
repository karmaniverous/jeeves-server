import { describe, expect, it } from 'vitest';

import { jeevesConfigSchema } from './schema.js';

/** The config's errors, as `<where>: <message>`. */
const errorsOf = (part: object): string[] =>
  (
    jeevesConfigSchema.safeParse({
      chromePath: '/chrome',
      auth: { modes: ['keys'] },
      scopes: { team: { allow: ['/r/team/**'], deny: ['/r/team/hr/**'] } },
      keys: { main: 'seed' },
      ...part,
    }).error?.issues ?? []
  ).map((issue) => `${issue.path.join('.')}: ${issue.message}`);

const insider = (scopes: unknown) => ({ insiders: { 'a@b.test': { scopes } } });

describe('a scopes list', () => {
  it.each([
    ['an insider', insider(['team', '/r/x/**'])],
    [
      'an insider, with a level',
      insider(['team', { path: '/r/x/**', level: 'read' }]),
    ],
    ['a key', { keys: { main: { key: 'seed', scopes: ['team', '/r/x/**'] } } }],
    ['outsiders', { outsiderPolicy: ['team', '/r/x/**'] }],
  ])(
    'of %s that mixes names and paths is refused',
    {
      meta: {
        harm: 'access',
        catches:
          'The paths of such a list are dropped, so that a person gets everything that the named scopes do not deny.',
      },
    },
    (_who, part) => {
      expect(errorsOf(part)).toEqual([
        expect.stringMatching(/mixes named scopes \("team"\) and paths/),
      ]);
    },
  );

  it.each([
    ['names', ['team']],
    ['paths', ['/r/x/**', '/r/y']],
    ['paths, some with a level', ['/r/x/**', { path: '/r/y', level: 'write' }]],
    ['nothing', []],
  ])(
    'of %s is taken',
    {
      meta: {
        harm: 'broken-upgrade',
        catches: 'A server with an ordinary list does not start any more.',
      },
    },
    (_what, scopes) => {
      expect(errorsOf(insider(scopes))).toEqual([]);
    },
  );
});
