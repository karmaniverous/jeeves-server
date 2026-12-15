/**
 * Sends the hooks' requests through the environment's proxy (`HTTPS_PROXY`, `NO_PROXY`), with Node's own proxy support and no dependency (Claude plugin spec §4.6, Decision 40): `http.setGlobalProxyFromEnv()`, Node 24.14 and later, covers `fetch` too. Changes Node's global agents.
 *
 * @packageDocumentation
 */

import * as http from 'node:http';

/** The part of `node:http` this module uses. */
export interface ProxySupport {
  setGlobalProxyFromEnv?: () => unknown;
}

/**
 * Turns on Node's proxy support from the environment, where this Node has
 * it.
 *
 * @param support - `node:http`, or a stand-in.
 * @returns Whether it was turned on: `false` where Node lacks it or refuses
 *   the environment's values.
 */
export const useEnvProxy = (support: ProxySupport = http): boolean => {
  if (typeof support.setGlobalProxyFromEnv !== 'function') return false;
  try {
    support.setGlobalProxyFromEnv();
    return true;
  } catch {
    return false;
  }
};
