import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { SCOPED_MACHINE_KEY_ERROR } from './api/identityAccess.js';
import { startWireApp, type WireApp } from './test/wire/wireApp.js';
import { credentialFor } from './test/wire/wireCredentials.js';
import { CLOSED_PORT_URL } from './test/wire/wireFetchGuard.js';
import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import type { WireCred } from './test/wire/wireTypes.js';
import { patchConfig } from './testing/grantWire.js';
import { serverError } from './testing/testApp.js';

let wire: WireApp;

beforeAll(async () => {
  wire = await startWireApp();
});

afterAll(async () => {
  await wire.close();
});

afterEach(() => {
  vi.restoreAllMocks();
  wire.reset();
});

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

const SCOPED_KEY: WireCred = { machineKey: 'scoped' };

/** The callers the runner proxy and OAuth serve. */
const ALLOWED: readonly (readonly [string, WireCred])[] = [
  ['session', { session: 'admin' }],
  ['scoped session', { session: 'scoped' }],
  ['unscoped machine key', { machineKey: 'primary' }],
];

/** The runner proxy entries: request, and the call the runner receives. */
const RUNNER_ENTRIES = [
  ['GET', '/api/runner/jobs', 'GET /jobs'],
  ['GET', '/api/runner/jobs/alpha', 'GET /jobs/alpha'],
  [
    'GET',
    '/api/runner/jobs/alpha/runs?limit=5',
    'GET /jobs/alpha/runs?limit=5',
  ],
  ['POST', '/api/runner/jobs/alpha/run', 'POST /jobs/alpha/run'],
  ['PATCH', '/api/runner/jobs/alpha/enable', 'PATCH /jobs/alpha/enable'],
  ['PATCH', '/api/runner/jobs/alpha/disable', 'PATCH /jobs/alpha/disable'],
  ['GET', '/api/runner/status', 'GET /status'],
] as const;

const OAUTH_QUERY = 'provider=wire&account=me';
const OAUTH_START_BODY = {
  provider: 'wire',
  account: 'me',
  clientId: 'c',
  clientSecret: 's',
};

/** Runner calls (`method url`) the fake runner received. */
let runnerCalls: string[];
/** Every outbound `fetch` URL (runner and token endpoints alike). */
let fetches: string[];

beforeEach(() => {
  runnerCalls = [];
  fetches = [];
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    fetches.push(url);
    if (!url.startsWith(CLOSED_PORT_URL)) return original(input, init);
    runnerCalls.push(
      `${init?.method ?? 'GET'} ${url.slice(CLOSED_PORT_URL.length)}`,
    );
    return Promise.resolve(Response.json({ ok: true }));
  });
});

/**
 * Send a request as a caller, its credential in `k` (machine keys) or the
 * session cookie.
 */
async function send(
  cred: WireCred,
  method: Method,
  url: string,
  payload: object = {},
) {
  const { query, headers } = credentialFor(cred, wire);
  const sep = url.includes('?') ? '&' : '?';
  return wire.app.inject({
    method,
    url: query ? `${url}${sep}${query}` : url,
    headers,
    ...(method === 'GET' || method === 'DELETE' ? {} : { payload }),
  });
}

describe.each([...ALLOWED, ['scoped machine key', SCOPED_KEY] as const])(
  'runner proxy, other routes, as a %s',
  (_name, cred) => {
    it.each([
      ['GET', '/api/runner/config'],
      ['POST', '/api/runner/config/apply'],
      ['POST', '/api/runner/jobs'],
      ['PUT', '/api/runner/jobs/alpha'],
      ['PUT', '/api/runner/jobs/alpha/script'],
      ['DELETE', '/api/runner/jobs/alpha'],
      ['POST', '/api/runner/jobs/alpha/enable'],
      ['GET', '/api/runner/nope/deeper'],
    ] as const)(
      'refuses %s %s, never calling the runner',
      {
        meta: {
          harm: 'access',
          catches:
            'Functions of the runner that are not offered, such as deleting jobs, can be reached through the server.',
        },
      },
      async (method, url) => {
        const res = await send(cred, method, url);
        expect(res.statusCode).toBe(404);
        expect(res.json()).toEqual(
          serverError('SERVER_NOT_FOUND', 'Not found'),
        );
        expect(runnerCalls).toEqual([]);
      },
    );
  },
);

describe('a scoped machine key (Decision 29)', () => {
  it.each([
    ...RUNNER_ENTRIES.map(([method, url]) => [method, url] as const),
    ['POST', '/api/oauth/start'],
    ['GET', `/api/oauth/status?${OAUTH_QUERY}`],
    ['GET', `/api/oauth/token?${OAUTH_QUERY}`],
  ] as const)(
    'is refused on %s %s, calling nothing',
    {
      meta: {
        harm: 'access',
        catches: 'A limited machine key can start jobs on the runner.',
      },
    },
    async (method, url) => {
      const res = await send(SCOPED_KEY, method, url, OAUTH_START_BODY);
      expect(res.statusCode).toBe(403);
      expect(res.json()).toEqual(
        serverError('SERVER_FORBIDDEN', SCOPED_MACHINE_KEY_ERROR),
      );
      expect(fetches).toEqual([]);
    },
  );
});

describe('a deny on /runner (server spec 3.24, Design 1)', () => {
  const READS = RUNNER_ENTRIES.filter(([method]) => method === 'GET');
  const calls = (entries: readonly (readonly [string, string, string])[]) =>
    entries.map(([, , call]) => call);

  it.each([
    ['none', {}, RUNNER_ENTRIES],
    ['one from write', { deny: [{ path: '/runner', level: 'write' }] }, READS],
    ['a full one', { deny: ['/runner/**'] }, []],
    ['one in the named scope', { scopes: 'closed' }, RUNNER_ENTRIES],
  ] as const)(
    '%s decides which jobs calls get through',
    {
      meta: {
        harm: 'unwanted-run',
        catches:
          'Someone kept from running jobs can still start or enable one.',
      },
    },
    async (_name, entry, through) => {
      patchConfig({
        scopes: {
          public: { allow: ['/none'] },
          closed: { deny: ['/runner'] },
        },
        insiders: {
          [WIRE_EMAILS.scoped]: { scopes: 'public', seed: 's', ...entry },
        },
      });
      for (const [method, url] of RUNNER_ENTRIES)
        await send({ session: 'scoped' }, method, url);
      expect(runnerCalls).toEqual(calls(through));
    },
  );
});
