import { describe, expect, it } from 'vitest';

import {
  AddressRefusedError,
  createGuardedLookup,
  httpsFetch,
  type Resolver,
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
  it.each([
    ['a private address', ['10.0.0.1']],
    ['a public and a loopback address', ['8.8.8.8', '127.0.0.1']],
    ['no address', []],
  ])(
    'refuses a host resolving to %s',
    {
      meta: {
        harm: 'access',
        catches:
          'A host name that resolves to an address inside the network is fetched.',
      },
    },
    async (_name, addresses) => {
      const result = await lookUp(resolverOf(...addresses), false);
      expect(result.error).toBeInstanceOf(AddressRefusedError);
    },
  );
});

describe('httpsFetch', () => {
  const init = {
    headers: {},
    redirect: 'manual' as const,
    signal: AbortSignal.timeout(30_000),
  };

  it.each(['https://127.0.0.1:1/x', 'https://[::1]:1/x', 'https://10.0.0.1/x'])(
    'refuses the IP literal of %s before connecting',
    {
      meta: {
        harm: 'access',
        catches:
          'An address inside the network, given as a number, is fetched.',
      },
    },
    async (url) => {
      await expect(httpsFetch(url, init)).rejects.toBeInstanceOf(
        AddressRefusedError,
      );
    },
  );
});
