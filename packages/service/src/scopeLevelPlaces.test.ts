/**
 * Levels in scopes (server spec 3.24, Designs 1 and 2) where one call needs more than one: copy, move and rename, folders that hold a file with a lower level, share links and `/event`.
 *
 * @packageDocumentation
 */

import { isDeepStrictEqual } from 'node:util';

import { computeMcpKey } from '@karmaniverous/jeeves-server-core';
import { describe, expect, it } from 'vitest';

import { filesIn } from './testing/filesIn.js';
import { patchConfig } from './testing/grantWire.js';
import {
  entriesOf,
  get,
  PERSON_SEED,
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

describe('a share link', () => {
  it(
    'opens when its maker may only read',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'Someone who may only read is given a link, and nobody can open it.',
      },
    },
    async () => {
      scopeTo(['public/** read']);
      const at = `${wire.rootUrl}/${FILE}`;
      const made = await post('/api/share', { path: at });
      const query = made.json<{ url: string }>().url.split('?')[1];
      expect((await get(`/api/raw${at}?${query}`, {})).statusCode).toBe(200);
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
      const setUp = (deny: Rules) => {
        scopeTo(['public/**'], deny);
        patchConfig({
          keys: {
            reads: { key: 'k-reads', scopes: entriesOf(['/event read']) },
            writes: { key: 'k-writes', scopes: entriesOf(['/event write']) },
          },
        });
      };
      const send = async (url: string, headers = {}) =>
        (
          await wire.app.inject({
            method: 'POST',
            url,
            headers,
            payload: { kind: 'ping' },
          })
        ).statusCode;
      const person = { 'x-jeeves-event-key': computeMcpKey(PERSON_SEED) };
      const keyed = (seed: string) => `/event?key=${computeInsiderKey(seed)}`;
      setUp([]);
      expect(await send('/event', person)).toBe(200);
      setUp(['/event write']);
      expect(await send('/event', person)).toBe(403);
      expect(await send(keyed('k-reads'))).toBe(401);
      expect(await send(keyed('k-writes'))).toBe(200);
    },
  );
});
