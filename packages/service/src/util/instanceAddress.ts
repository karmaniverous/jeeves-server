/**
 * The instance's address as its Claude plugin knows it (`publicUrl` in the plugin's instance file): HTTPS, without credentials, query, fragment or trailing slash. The plugin takes an answer for its own by it, so it is written the way the plugin's generator writes it. Pure.
 *
 * @packageDocumentation
 */

import { parsePlainHttpsUrl } from '@karmaniverous/jeeves-server-core';

/**
 * The address of a configured `publicUrl`.
 *
 * @param publicUrl - The setting.
 * @returns It, or undefined when a plugin couldn't use it.
 */
export function instanceAddress(
  publicUrl: string | undefined,
): string | undefined {
  const url = parsePlainHttpsUrl(publicUrl ?? '');
  return url && `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}
