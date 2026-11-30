/**
 * The access hook's eventKey entry (`POST /event`, Decision 74): an
 * unscoped insider's event link, machine keys' 3.16 event keys, and never
 * a share key or a scoped key. Real hook and HMAC keys; echo handlers.
 *
 * @packageDocumentation
 */

import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { signEventKey } from '../auth/eventKeys.js';
import { accessHookApp } from '../testing/accessHookApp.js';
import {
  INSIDER_EMAIL,
  INSIDER_SEED,
  MACHINE_SEED,
  makeRuntimeConfig,
  scopes,
} from '../testing/authFixture.js';
import { serverError } from '../testing/testApp.js';
import { computeInsiderKey, computePathKey } from '../util/crypto.js';

const SCOPED_MACHINE_SEED = 'scoped-machine-seed-0123456789';

const config = makeRuntimeConfig({
  extraKeys: [
    { name: 'scoped', seed: SCOPED_MACHINE_SEED, scopes: scopes(['/r/**']) },
  ],
});

vi.mock('../config/index.js', () => ({ getConfig: () => config }));

let app: FastifyInstance;

beforeAll(async () => {
  app = await accessHookApp(await import('./accessHook.js'));
});

afterAll(async () => {
  await app.close();
});

describe('eventKey entries', () => {
  it("admit an unscoped insider's event link (Decision 74)", async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/event?k=${signEventKey(INSIDER_SEED)}`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      access: { class: 'eventKey', keyName: INSIDER_EMAIL },
    });
  });

  it.each([
    ['a machine path key for /event', computePathKey(MACHINE_SEED, '/event')],
    ['an unscoped machine insider key', computeInsiderKey(MACHINE_SEED)],
  ])('admit %s', async (_label, key) => {
    const res = await app.inject({ method: 'POST', url: `/event?k=${key}` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      access: { class: 'eventKey', keyName: 'machine' },
    });
  });

  it.each([
    ['no key', ''],
    [
      'a scoped machine insider key',
      `?k=${computeInsiderKey(SCOPED_MACHINE_SEED)}`,
    ],
    [
      'an insider path key for another path',
      `?k=${computePathKey(INSIDER_SEED, '/r/a.md')}`,
    ],
    // Share keys: a share of a root named `event`, or of everything.
    [
      'an insider share of /event',
      `?k=${computePathKey(INSIDER_SEED, '/event')}`,
    ],
    [
      'an insider share of everything',
      `?k=${computePathKey(INSIDER_SEED, '')}`,
    ],
  ])('refuse %s', async (_label, query) => {
    const res = await app.inject({ method: 'POST', url: `/event${query}` });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual(
      serverError('SERVER_UNAUTHORIZED', 'Unauthorized'),
    );
  });
});
