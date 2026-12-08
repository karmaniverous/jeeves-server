/**
 * `isPublicAddress`: whether an IP address may be fetched from (not loopback, private, link-local, shared, multicast, reserved or documentation space).
 *
 * Pure. Used by the CIMD fetch so a `client_id` can't make the server request
 * an address on its own host or network. IPv4-mapped and IPv4-compatible
 * IPv6 addresses are judged by the IPv4 address they carry, and NAT64
 * addresses are refused outright.
 *
 * @packageDocumentation
 */

import { BlockList, isIP, isIPv4 } from 'node:net';

/** Ranges never fetched from (IANA special-purpose registries). */
const BLOCKED: readonly [string, number, 'ipv4' | 'ipv6'][] = [
  ['0.0.0.0', 8, 'ipv4'], // "this" network
  ['10.0.0.0', 8, 'ipv4'], // private
  ['100.64.0.0', 10, 'ipv4'], // shared (CGNAT)
  ['127.0.0.0', 8, 'ipv4'], // loopback
  ['169.254.0.0', 16, 'ipv4'], // link-local, cloud metadata
  ['172.16.0.0', 12, 'ipv4'], // private
  ['192.0.0.0', 24, 'ipv4'], // IETF protocol assignments
  ['192.0.2.0', 24, 'ipv4'], // documentation
  ['192.88.99.0', 24, 'ipv4'], // 6to4 relay anycast
  ['192.168.0.0', 16, 'ipv4'], // private
  ['198.18.0.0', 15, 'ipv4'], // benchmarking
  ['198.51.100.0', 24, 'ipv4'], // documentation
  ['203.0.113.0', 24, 'ipv4'], // documentation
  ['224.0.0.0', 4, 'ipv4'], // multicast
  ['240.0.0.0', 4, 'ipv4'], // reserved, broadcast
  ['::', 128, 'ipv6'], // unspecified
  ['::1', 128, 'ipv6'], // loopback
  ['64:ff9b::', 96, 'ipv6'], // NAT64
  ['64:ff9b:1::', 48, 'ipv6'], // local NAT64
  ['100::', 64, 'ipv6'], // discard
  ['2001::', 23, 'ipv6'], // IETF protocol assignments
  ['2001:db8::', 32, 'ipv6'], // documentation
  ['2002::', 16, 'ipv6'], // 6to4
  ['fc00::', 7, 'ipv6'], // unique local
  ['fe80::', 10, 'ipv6'], // link-local
  ['fec0::', 10, 'ipv6'], // site-local (deprecated)
  ['ff00::', 8, 'ipv6'], // multicast
];

const blockList = new BlockList();
for (const [network, prefix, family] of BLOCKED)
  blockList.addSubnet(network, prefix, family);

/**
 * The IPv4 address an IPv4-mapped (`::ffff:a.b.c.d`) or IPv4-compatible
 * (`::a.b.c.d`) IPv6 address carries, in either spelling.
 *
 * @param address - An IPv6 address.
 * @returns The IPv4 address, or `undefined`.
 */
function embeddedIPv4(address: string): string | undefined {
  const match =
    /^::(?:ffff:)?(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/i.exec(
      address,
    );
  if (!match) return undefined;
  if (match[1]) return match[1];
  const high = parseInt(match[2], 16);
  const low = parseInt(match[3], 16);
  return [high >> 8, high & 255, low >> 8, low & 255].join('.');
}

/**
 * Whether an address is a public unicast address the server may fetch from.
 *
 * @param address - An IPv4 or IPv6 address (IPv6 without brackets).
 * @returns `false` for anything that isn't an IP address, and for every
 *   blocked range.
 */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return false;
  if (family === 4) return !blockList.check(address, 'ipv4');
  const v4 = embeddedIPv4(address.replace(/%.*$/, ''));
  if (v4 !== undefined) return isIPv4(v4) && isPublicAddress(v4);
  return !blockList.check(address, 'ipv6');
}

/**
 * Whether a URL's host is an IP literal that isn't public. A connection to
 * an IP literal skips DNS, so this is checked before connecting.
 *
 * @param hostname - `URL.hostname` (IPv6 in brackets).
 * @returns `true` for a non-public IP literal; `false` for a public one or a
 *   host name.
 */
export function isRefusedIpLiteral(hostname: string): boolean {
  const host = hostname.replace(/^\[(.*)\]$/, '$1');
  return isIP(host) !== 0 && !isPublicAddress(host);
}
