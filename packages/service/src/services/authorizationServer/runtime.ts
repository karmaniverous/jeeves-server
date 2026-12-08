/**
 * The running authorization server: the grant store loaded from `grantDir` at startup, the in-memory access-token table, the rotation memory, the pending authorize requests and the authorization codes, held for the life of the process. It counts as active only while the running config still enables it over the same `grantDir` (Decision 135): turning it off by a config reload refuses every access token and grant while it stays off, and turning it back on over the same folder makes those not yet expired count again (the tables are kept); turning it on for the first time takes a restart, which loads the store. Reads the grant folder at startup.
 *
 * @packageDocumentation
 */

import type { RuntimeConfig } from '../../config/types.js';
import { type AuthorizationCodes, createAuthorizationCodes } from './codes.js';
import { type GrantStore, loadGrantStore } from './grantStore.js';
import {
  createPendingRequests,
  type PendingRequests,
} from './pendingRequests.js';
import { createRecentRotations, type RecentRotations } from './rotations.js';
import {
  authorizationServerOf,
  type AuthorizationServerSettings,
} from './settings.js';
import { type AccessTokenTable, createAccessTokenTable } from './tokens.js';

/** What the authorization server holds while the process runs. */
export interface AuthorizationServerState {
  /** The grants. */
  store: GrantStore;
  /** The access tokens (memory only, Decision 129). */
  tokens: AccessTokenTable;
  /** The last rotation of each grant, for the reuse grace (Decision 130). */
  rotations: RecentRotations;
  /** Authorize requests waiting for sign-in and consent (spec §5.1). */
  pending: PendingRequests;
  /** Authorization codes (spec §5.1). */
  codes: AuthorizationCodes;
}

/** The authorization server while the running config enables it. */
export interface ActiveAuthorizationServer extends AuthorizationServerState {
  /** The running config's settings. */
  settings: AuthorizationServerSettings;
}

/** The state, once started. */
let state: AuthorizationServerState | undefined;

/**
 * Start the authorization server when the config enables it: load the grant
 * store and start empty token tables.
 *
 * @param config - Runtime config.
 * @param onSkip - Told of each file in `grantDir` that isn't a grant.
 * @returns The state, or undefined when the config doesn't enable it.
 */
export async function startAuthorizationServer(
  config: RuntimeConfig,
  onSkip?: (file: string, reason: string) => void,
): Promise<AuthorizationServerState | undefined> {
  const settings = authorizationServerOf(config);
  state = settings && {
    store: await loadGrantStore(settings.grantDir, onSkip),
    tokens: createAccessTokenTable(),
    rotations: createRecentRotations(),
    pending: createPendingRequests(),
    codes: createAuthorizationCodes(),
  };
  return state;
}

/** Forget the state (tests; a process that stops serving). */
export function stopAuthorizationServer(): void {
  state = undefined;
}

/**
 * The authorization server, when it was started and the running config
 * still enables it with the same `grantDir`.
 *
 * @param config - The running config.
 * @returns It, or undefined.
 */
export function activeAuthorizationServer(
  config: RuntimeConfig,
): ActiveAuthorizationServer | undefined {
  const settings = authorizationServerOf(config);
  if (!state || !settings || settings.grantDir !== state.store.grantDir)
    return undefined;
  return { ...state, settings };
}
