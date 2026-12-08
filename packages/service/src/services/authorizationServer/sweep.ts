/**
 * The grant sweep (spec 3.19 §5.4, Decision 143): at startup and every 24 hours, delete the grants that are idle-expired or whose insider is no longer in config (logging `grant_revoked` with `idle` or `insiderRemoved`), and forget expired access tokens. Refusal never waits for it: the token and refresh checks test the same things themselves. Writes the grant store; logs events.
 *
 * @packageDocumentation
 */

import type { RuntimeConfig } from '../../config/types.js';
import { grantRefusal } from './grantLife.js';
import { revokeGrant } from './grants.js';
import {
  type ActiveAuthorizationServer,
  activeAuthorizationServer,
} from './runtime.js';

/** How often the sweep runs after startup (ms). */
export const SWEEP_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** What one sweep did. */
export interface SweepOutcome {
  /** Grants deleted. */
  grants: number;
  /** Access tokens forgotten. */
  tokens: number;
}

/**
 * Sweep once.
 *
 * @param as - The running authorization server.
 * @param config - The running config.
 * @param now - The time now (ms).
 * @returns What it did.
 */
export async function sweepGrants(
  as: ActiveAuthorizationServer,
  config: RuntimeConfig,
  now: number,
): Promise<SweepOutcome> {
  let grants = 0;
  for (const grant of as.store.list()) {
    const refusal = grantRefusal(
      config,
      as.settings.grantIdleDays,
      grant,
      now,
      Date.parse(grant.lastRefreshedAt),
    );
    // A grant past a session cut-off is ended by the revocation that set
    // it, not here.
    if (refusal === 'idle' || refusal === 'insiderRemoved')
      if (await revokeGrant(as, grant.id, refusal, grant.insider)) grants++;
  }
  return { grants, tokens: as.tokens.sweepExpired(now) };
}

/**
 * Sweep now and every {@link SWEEP_INTERVAL_MS} while the authorization
 * server is active under the running config. A failed sweep is reported
 * and the next one still runs.
 *
 * @param currentConfig - The running config, read at each sweep.
 * @param onError - Told of a sweep that failed.
 * @returns A function that stops the schedule.
 */
export function scheduleGrantSweep(
  currentConfig: () => RuntimeConfig,
  onError: (error: unknown) => void,
): () => void {
  const run = (): void => {
    const config = currentConfig();
    const as = activeAuthorizationServer(config);
    if (as) sweepGrants(as, config, Date.now()).catch(onError);
  };
  run();
  const timer = setInterval(run, SWEEP_INTERVAL_MS);
  timer.unref();
  return () => {
    clearInterval(timer);
  };
}
