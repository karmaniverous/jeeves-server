/**
 * Levels in scopes (server spec 3.24, Designs 1 and 2) where one call needs more than one: copy, move and rename, folders that hold a file with a lower level, upload links and `/event`.
 *
 * @packageDocumentation
 */

import { isDeepStrictEqual } from 'node:util';

import { describe, expect, it } from 'vitest';

import { filesIn } from './testing/filesIn.js';
import { patchConfig } from './testing/grantWire.js';
import {
  entriesOf,
  get,
  post,
  type Rules,
  scopeTo,
  useScopedPerson,
  wire,
} from './testing/scopedPerson.js';
import { computeInsiderKey } from './util/crypto.js';

useScopedPerson();

/** An operation on a file or folder, from the content root. */
const operate = (
  operation: 'copy' | 'move' | 'rename' | 'delete',
  target: string,
  body: { destination?: string; name?: string } = {},
) =>
  post(`/api/${operation}${wire.rootUrl}/${target}`, {
    ...body,
    ...(body.destination === undefined
      ? {}
      : { destination: `${wire.rootUrl.slice(1)}/${body.destination}` }),
    ...(operation === 'copy' ? {} : { userConfirmed: true }),
  });

const FILE = 'public/shared.md';
const TO = { destination: 'private' };
const NAME = { name: 'renamed.md' };

describe('a level on each side', () => {
  it.each([
    ['copy', FILE, TO, ['public/** read', 'private/** write'], [], true],
    ['copy', FILE, TO, ['public/** read', 'private/** read'], [], false],
    ['copy', FILE, TO, ['private/**'], [], false],
    ['move', FILE, TO, ['public/**', 'private/** write'], [], true],
    ['move', FILE, TO, ['public/** write', 'private/**'], [], false],
    ['move', FILE, TO, ['public/**', 'private/** read'], [], false],
    ['rename', FILE, NAME, ['public/**'], [], true],
    ['rename', FILE, NAME, ['public/** write'], [], false],
    [
      'rename',
      FILE,
      NAME,
      ['public/**'],
      ['public/renamed.md destructive'],
      false,
    ],
    // A folder with a file that may only be read.
    [
      'delete',
      'public/deeper',
      {},
      ['public/**'],
      ['public/deeper/leaf.md write'],
      false,
    ],
    [
      'move',
      'public/deeper',
      TO,
      ['public/**', 'private/**'],
      ['public/deeper/leaf.md write'],
      false,
    ],
  ] as const)(
    '%s %s to %o with %j, without %j: %s',
    {
      meta: {
        harm: 'access',
        catches:
          'Someone takes a file away from a folder they may not change, or puts one into it, because only one side is checked.',
      },
    },
    async (operation, target, body, allow, deny, allowed) => {
      scopeTo(allow, deny);
      const before = filesIn(wire.contentDir);
      const res = await operate(operation, target, body);
      expect({
        done: res.statusCode < 300,
        refused: res.body.includes('SERVER_OUT_OF_SCOPE'),
        unchanged: isDeepStrictEqual(filesIn(wire.contentDir), before),
      }).toEqual({ done: allowed, refused: !allowed, unchanged: !allowed });
    },
  );
});

describe('an upload link', () => {
  it(
    'writes only as long as its maker may',
    {
      meta: {
        harm: 'access',
        catches:
          'A link made by someone who may write still writes after they were held to reading.',
      },
    },
    async () => {
      const put = async (change: () => void) => {
        scopeTo(['public/** write']);
        const made = await post(
          `/api/upload-link${wire.rootUrl}/public/up.bin`,
          { mode: 'create' },
        );
        const { url } = made.json<{ url: string }>();
        change();
        const res = await wire.app.inject({
          method: 'PUT',
          url: url.replace('https://wire.test', ''),
          headers: { 'content-type': 'application/octet-stream' },
          payload: Buffer.from('new'),
        });
        return res.statusCode < 300;
      };
      expect(
        await put(() => {
          scopeTo(['public/** read']);
        }),
      ).toBe(false);
      expect(await put(() => undefined)).toBe(true);
    },
  );
});

describe('/event', () => {
  it(
    'takes events from whoever may write there',
    {
      meta: {
        harm: 'access',
        catches:
          'A person or key that is held to reading on /event still sends events, which run commands.',
      },
    },
    async () => {
      const own = async (deny: Rules) => {
        scopeTo(['public/**'], deny);
        patchConfig({
          keys: {
            reads: { key: 'k-reads', scopes: entriesOf(['/event read']) },
            writes: { key: 'k-writes', scopes: entriesOf(['/event write']) },
          },
        });
        const { access } = (await get('/api/auth/status?check=/event')).json<{
          access: { level: string | null }[];
        }>();
        return access[0].level;
      };
      const send = async (seed: string) =>
        (
          await wire.app.inject({
            method: 'POST',
            url: `/event?key=${computeInsiderKey(seed)}`,
            payload: { kind: 'ping' },
          })
        ).statusCode;
      expect(await own([])).toBe('destructive');
      expect(await own(['/event write'])).toBe('read');
      expect(await send('k-reads')).toBe(401);
      expect(await send('k-writes')).toBe(200);
    },
  );
});
