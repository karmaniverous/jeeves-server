/**
 * Access classes through the real app (`registerServerApp`), for the credentials that `accessMatrix.test.ts` leaves out: one real catalog route per class against the `_internal` key (never an admin, still reads content for export renders), an expired share key, and share keys for `/event`.
 *
 * @packageDocumentation
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startWireApp, type WireApp } from '../test/wire/wireApp.js';
import { credentialFor } from '../test/wire/wireCredentials.js';
import type { WireCred } from '../test/wire/wireTypes.js';
import type { AccessClass } from './routeAccess.js';

let wire: WireApp;

beforeAll(async () => {
  wire = await startWireApp();
});

afterAll(async () => {
  await wire.close();
});

/** A real catalog route per class (`{root}`: the content root). */
const ROUTES: Record<
  AccessClass,
  { method: 'GET' | 'POST' | 'DELETE'; url: string; payload?: object }
> = {
  public: { method: 'GET', url: '/health' },
  machineSeed: { method: 'GET', url: '/insider-key' },
  eventKey: { method: 'POST', url: '/event', payload: { kind: 'ping' } },
  navigation: { method: 'GET', url: '/api/path/{root}/public' },
  content: { method: 'GET', url: '/api/file/{root}/public/shared.md' },
  'content+insider': {
    method: 'DELETE',
    url: '/api/export-cache/{root}/public/shared.md',
  },
  insider: {
    method: 'POST',
    url: '/api/share',
    payload: { path: '/{root}/public/shared.md' },
  },
  admin: { method: 'GET', url: '/config' },
};

const CLASSES = Object.keys(ROUTES) as AccessClass[];

/** Outcome: 2xx, or the status and code. */
type Outcome = 'ok' | `${string} ${string}`;

const E401 = '401 SERVER_UNAUTHORIZED';
const E403_ADMIN = '403 SERVER_FORBIDDEN';

/** Every class `outcome`, with overrides. */
const all = (
  outcome: Outcome,
  overrides: Partial<Record<AccessClass, Outcome>> = {},
): Record<AccessClass, Outcome> => ({
  ...(Object.fromEntries(CLASSES.map((c) => [c, outcome])) as Record<
    AccessClass,
    Outcome
  >),
  ...overrides,
});

const PUBLIC_DIR = '/{root}/public';

const MATRIX: [string, WireCred | undefined, Record<AccessClass, Outcome>][] = [
  [
    '_internal machine key',
    { machineKey: 'internal' },
    all('ok', { machineSeed: E401, admin: E403_ADMIN }),
  ],
  [
    'expired share key',
    { share: 'expired', path: PUBLIC_DIR },
    all(E401, { public: 'ok' }),
  ],
  [
    'share key for /event by a machine key',
    { share: 'path', path: '/event', signer: 'primary' },
    all(E401, { public: 'ok', eventKey: 'ok' }),
  ],
  [
    // An insider's event links are signed with a seed derived for them
    // (Decision 74), so a share of `/event` is never an event key.
    'share key for /event by an unscoped insider',
    { share: 'path', path: '/event' },
    all(E401, { public: 'ok' }),
  ],
];

/** Send `cls`'s route with `cred`. */
async function send(cls: AccessClass, cred: WireCred | undefined) {
  const route = ROUTES[cls];
  const root = wire.rootUrl.slice(1);
  const { query, headers } = credentialFor(cred, wire);
  const url = route.url.split('{root}').join(root);
  const payload = route.payload
    ? (JSON.parse(
        JSON.stringify(route.payload).split('{root}').join(root),
      ) as object)
    : undefined;
  wire.reset();
  return wire.app.inject({
    method: route.method,
    url: `${url}${query ? `?${query}` : ''}`,
    headers,
    ...(payload ? { payload } : {}),
  });
}

const cases = MATRIX.flatMap(([label, cred, expected]) =>
  CLASSES.map((cls) => [cls, label, cred, expected[cls]] as const),
);

describe('access classes on real catalog routes', () => {
  it.each(cases)(
    '%s, %s',
    {
      meta: {
        harm: 'access',
        catches:
          'A route is open to a credential that its access class does not admit.',
      },
    },
    async (cls, _label, cred, outcome) => {
      const res = await send(cls, cred);
      const actual: Outcome =
        res.statusCode < 300
          ? 'ok'
          : `${String(res.statusCode)} ${String(res.json<{ code?: string }>().code)}`;
      expect(actual).toBe(outcome);
    },
  );
});

describe('the _internal machine key', () => {
  const internal = { machineKey: 'internal' } as const;

  it(
    'gets no admin detail from /status',
    {
      meta: {
        harm: 'access',
        catches:
          "The server's own internal key shows what is meant for administrators.",
      },
    },
    async () => {
      const { query } = credentialFor(internal, wire);
      const admin = credentialFor({ machineKey: 'primary' }, wire);
      const [asInternal, asAdmin] = await Promise.all([
        wire.app.inject(`/status?${String(query)}`),
        wire.app.inject(`/status?${String(admin.query)}`),
      ]);
      expect(asInternal.body.length).toBeLessThan(asAdmin.body.length);
    },
  );
});
