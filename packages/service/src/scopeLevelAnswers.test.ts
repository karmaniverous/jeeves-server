/**
 * What the server says about someone's own access (server spec 3.24, Designs 1 and 2): `authStatus`'s `check`, and the `level` of the listings and of a file.
 *
 * @packageDocumentation
 */

import { ACCESS_CHECK_MAX } from '@karmaniverous/jeeves-server-core';
import { describe, expect, it } from 'vitest';

import {
  get,
  PERSON_SEED,
  scopeTo,
  useScopedPerson,
  wire,
} from './testing/scopedPerson.js';
import { computePathKey } from './util/crypto.js';

useScopedPerson();

const FILE = 'public/shared.md';

describe("authStatus's check", () => {
  const ask = async (query: string, headers?: Record<string, string>) => {
    const res = await get(`/api/auth/status?${query}`, headers);
    return res.statusCode === 200
      ? res.json<{ access?: unknown }>().access
      : res.json<{ code: string }>().code;
  };

  it(
    'tells nobody what is there outside their scopes',
    {
      meta: {
        harm: 'access',
        catches:
          'The answer for a hidden file differs from that for a missing one, or a visitor gets one at all.',
      },
    },
    async () => {
      scopeTo(['public/** read']);
      const paths = ['private/secret.md', 'private/none.md', 'public/none.md']
        .map((name) => `${wire.rootUrl}/${name}`)
        .concat('/none');
      expect(await ask(paths.map((p) => `check=${p}`).join('&'))).toEqual(
        paths.map((p, i) => ({ path: p, level: i === 2 ? 'read' : null })),
      );
      const answers = await Promise.all(
        paths.slice(0, 2).map((p) => get(`/api/file${p}`)),
      );
      expect(answers[0].body).toBe(answers[1].body);
      const share = `path=${wire.rootUrl}/${FILE}&k=${computePathKey(PERSON_SEED, `${wire.rootUrl}/${FILE}`)}`;
      expect(await ask(`check=${paths[2]}`, {})).toBeUndefined();
      expect(await ask(`check=${paths[2]}&${share}`, {})).toBeUndefined();
      expect(await ask(`check=${wire.rootUrl}/public/../private`)).toBe(
        'SERVER_INVALID_PATH',
      );
    },
  );

  it(
    'answers for a limited number of paths',
    {
      meta: {
        harm: 'outage',
        catches:
          'One request has the server look up any number of paths on disk.',
      },
    },
    async () => {
      scopeTo(['public/**']);
      const many = (n: number) => Array(n).fill('check=/r').join('&');
      expect(await ask(many(ACCESS_CHECK_MAX))).toHaveLength(ACCESS_CHECK_MAX);
      expect(await ask(many(ACCESS_CHECK_MAX + 1))).toBe('FST_ERR_VALIDATION');
    },
  );
});

describe('the level in replies', () => {
  it(
    'is that of each entry, and is left out without levels',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'The site offers changes that fail, or hides them from people whose scopes have no level.',
      },
    },
    async () => {
      const levels = async () => {
        const browse = async (folder: string) => {
          const body = (await get(`/api/path${wire.rootUrl}${folder}`)).json<{
            level?: string;
            entries: { name: string; level?: string }[];
          }>();
          return [
            body.level,
            ...body.entries.map((e) => `${e.name} ${String(e.level)}`),
          ];
        };
        const file = await get(`/api/file${wire.rootUrl}/${FILE}`);
        return [
          ...(await browse('')),
          ...(await browse('/public')),
          file.json<{ level?: string }>().level,
        ];
      };
      scopeTo(
        ['public/** write', 'private/secret.md'],
        ['public/deeper write'],
      );
      expect(await levels()).toEqual([
        null,
        'private null',
        'public write',
        'write',
        'deeper read',
        'shared.md write',
        'write',
      ]);
      scopeTo(['public/**']);
      expect((await levels()).join()).not.toMatch(/read|write|destr|null/);
    },
  );
});
