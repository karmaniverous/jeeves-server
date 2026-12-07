/**
 * `httpsFetch`: the CIMD fetch's default transport, an HTTPS GET on `node:https` that refuses any non-public address, checked on the address actually connected to.
 *
 * Network I/O. An IP-literal host is checked before connecting; a host name is
 * resolved through `guardedLookup`, which refuses the connection if any
 * address it resolves to is not public, so DNS can't point the fetch at the
 * server's own network. Redirects are never followed (`node:https` doesn't).
 *
 * @packageDocumentation
 */

import { lookup as dnsLookup } from 'node:dns';
import type { IncomingMessage } from 'node:http';
import { request } from 'node:https';
import type { LookupFunction } from 'node:net';
import { Readable } from 'node:stream';

import { isPublicAddress, isRefusedIpLiteral } from './publicAddress.js';

/** The part of WHATWG `fetch` the CIMD fetch uses. */
export type FetchLike = (
  url: string,
  init: {
    headers: Record<string, string>;
    redirect: 'manual';
    signal: AbortSignal;
  },
) => Promise<Response>;

/** The fetch was refused because the host is, or resolves to, a non-public address. */
export class AddressRefusedError extends Error {
  /**
   * @param host - The host or address refused.
   */
  constructor(host: string) {
    super(`refused to connect to a non-public address: ${host}`);
    this.name = 'AddressRefusedError';
  }
}

/** The resolver `guardedLookup` checks (`dns.lookup` with `all: true`). */
export type Resolver = (
  hostname: string,
  options: { all: true; family?: number },
  callback: (
    error: NodeJS.ErrnoException | null,
    addresses: { address: string; family: number }[],
  ) => void,
) => void;

/**
 * Build a connection `lookup` that refuses a host resolving to any
 * non-public address.
 *
 * @param resolve - The resolver (default: `dns.lookup`).
 * @returns A `lookup` for `net.connect` and `https.request`.
 */
export function createGuardedLookup(
  resolve: Resolver = dnsLookup,
): LookupFunction {
  return (hostname, options, callback) => {
    const family =
      typeof options.family === 'number' ? options.family : undefined;
    resolve(hostname, { all: true, family }, (error, addresses) => {
      if (error) {
        callback(error, '', 0);
        return;
      }
      if (
        addresses.length === 0 ||
        addresses.some((a) => !isPublicAddress(a.address))
      ) {
        callback(new AddressRefusedError(hostname), '', 0);
        return;
      }
      const [first] = addresses;
      if (options.all) callback(null, addresses);
      else callback(null, first.address, first.family);
    });
  };
}

/**
 * A `node:http` response as a WHATWG `Response`, its body streamed.
 *
 * @param res - The incoming response.
 * @returns The `Response`.
 */
export function toWebResponse(res: IncomingMessage): Response {
  const headers = new Headers();
  for (const [name, value] of Object.entries(res.headers)) {
    for (const one of [value ?? []].flat()) headers.append(name, one);
  }
  const status = res.statusCode ?? 502;
  const body = [101, 204, 205, 304].includes(status)
    ? null
    : (Readable.toWeb(res) as ReadableStream<Uint8Array>);
  return new Response(body, { status, headers });
}

/**
 * GET an `https` URL from a public address only, without following redirects.
 *
 * @param url - The URL.
 * @param init - Headers and the abort signal (`redirect` is always manual).
 * @returns The response, its body still streaming.
 */
export const httpsFetch: FetchLike = (url, init) =>
  new Promise((resolve, reject) => {
    const target = new URL(url);
    if (target.protocol !== 'https:') {
      reject(new Error(`not an https URL: ${url}`));
      return;
    }
    if (isRefusedIpLiteral(target.hostname)) {
      reject(new AddressRefusedError(target.hostname));
      return;
    }
    const req = request(
      target,
      {
        headers: init.headers,
        lookup: createGuardedLookup(),
        method: 'GET',
        signal: init.signal,
      },
      (res) => {
        resolve(toWebResponse(res));
      },
    );
    req.on('error', reject);
    req.end();
  });
