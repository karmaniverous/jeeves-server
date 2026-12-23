// @vitest-environment node
import { createServer, get, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  AddressRefusedError,
  createGuardedLookup,
  httpsFetch,
  type Resolver,
  toWebResponse,
} from './httpsFetch.js';

/** A resolver that answers the given addresses. */
const resolverOf =
  (...addresses: string[]): Resolver =>
  (_host, _options, callback) => {
    callback(
      null,
      addresses.map((address) => ({
        address,
        family: address.includes(':') ? 6 : 4,
      })),
    );
  };

/** Run a lookup and collect what it calls back with. */
function lookUp(resolver: Resolver, all: boolean) {
  return new Promise<{ error: unknown; address: unknown; family: unknown }>(
    (resolve) => {
      createGuardedLookup(resolver)(
        'client.example',
        { all },
        (error, address, family) => {
          resolve({ error, address, family });
        },
      );
    },
  );
}

describe('createGuardedLookup', () => {
  it('answers the first public address', async () => {
    const result = await lookUp(resolverOf('8.8.8.8', '1.1.1.1'), false);
    expect(result).toEqual({ error: null, address: '8.8.8.8', family: 4 });
  });

  it('answers every address when asked for all', async () => {
    const result = await lookUp(resolverOf('8.8.8.8', '2606:4700::1'), true);
    expect(result.address).toEqual([
      { address: '8.8.8.8', family: 4 },
      { address: '2606:4700::1', family: 6 },
    ]);
  });

  it.each([
    ['a private address', ['10.0.0.1']],
    ['a public and a loopback address', ['8.8.8.8', '127.0.0.1']],
    ['no address', []],
  ])('refuses a host resolving to %s', async (_name, addresses) => {
    const result = await lookUp(resolverOf(...addresses), false);
    expect(result.error).toBeInstanceOf(AddressRefusedError);
  });

  it('passes a resolution error on', async () => {
    const failure = Object.assign(new Error('ENOTFOUND'), {
      code: 'ENOTFOUND',
    });
    const result = await lookUp((_h, _o, cb) => {
      cb(failure, []);
    }, false);
    expect(result.error).toBe(failure);
  });

  it('passes the requested family to the resolver', async () => {
    let seen: unknown;
    await new Promise<void>((resolve) => {
      createGuardedLookup((_h, options, cb) => {
        seen = options;
        cb(null, [{ address: '8.8.8.8', family: 4 }]);
      })('client.example', { family: 4 }, () => {
        resolve();
      });
    });
    expect(seen).toEqual({ all: true, family: 4 });
  });
});

describe('httpsFetch', () => {
  const init = {
    headers: {},
    redirect: 'manual' as const,
    signal: AbortSignal.timeout(30_000),
  };

  it('refuses an http URL', async () => {
    await expect(httpsFetch('http://8.8.8.8/x', init)).rejects.toThrow(
      'not an https URL',
    );
  });

  it.each(['https://127.0.0.1:1/x', 'https://[::1]:1/x', 'https://10.0.0.1/x'])(
    'refuses the IP literal of %s before connecting',
    async (url) => {
      await expect(httpsFetch(url, init)).rejects.toBeInstanceOf(
        AddressRefusedError,
      );
    },
  );

  it('refuses a host name that resolves to loopback', async () => {
    await expect(
      httpsFetch('https://localhost:1/x', init),
    ).rejects.toBeInstanceOf(AddressRefusedError);
  });
});

describe('toWebResponse', () => {
  let port = 0;
  const server = createServer((req, res) => {
    if (req.url === '/empty') {
      res.writeHead(204).end();
      return;
    }
    res.setHeader('set-cookie', ['a=1', 'b=2']);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{"ok":true}');
  });
  beforeAll(async () => {
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    port = (server.address() as AddressInfo).port;
  });
  afterAll(() => {
    server.close();
  });

  const fetchRaw = (path: string) =>
    new Promise<IncomingMessage>((resolve) => {
      get(`http://127.0.0.1:${String(port)}${path}`, resolve);
    });

  it('carries the status, headers and body', async () => {
    const response = toWebResponse(await fetchRaw('/doc'));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/json');
    expect(response.headers.getSetCookie()).toEqual(['a=1', 'b=2']);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('has no body for a 204', async () => {
    const response = toWebResponse(await fetchRaw('/empty'));
    expect(response.status).toBe(204);
    expect(response.body).toBeNull();
  });
});
