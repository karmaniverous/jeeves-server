/**
 * Test fixture: a running authorization server over a temp grant folder (store, token table, rotation memory, pending requests, codes, settings) and a runtime config whose insiders it serves, built without the app. Test-only.
 *
 * @packageDocumentation
 */

import type { ResolvedInsider, RuntimeConfig } from '../config/types.js';
import { createAuthorizationCodes } from '../services/authorizationServer/codes.js';
import { loadGrantStore } from '../services/authorizationServer/grantStore.js';
import { createPendingRequests } from '../services/authorizationServer/pendingRequests.js';
import { createRecentRotations } from '../services/authorizationServer/rotations.js';
import type { ActiveAuthorizationServer } from '../services/authorizationServer/runtime.js';
import { createAccessTokenTable } from '../services/authorizationServer/tokens.js';
import { makeRuntimeConfig } from './authFixture.js';

/** The insider the fixture's grants belong to. */
export const GRANT_INSIDER = 'ann@example.com';

/** The fixture insider. */
export const grantInsider = (
  change: Partial<ResolvedInsider> = {},
): ResolvedInsider => ({
  email: GRANT_INSIDER,
  seed: 'ann-login-seed',
  scopes: null,
  keyCreatedAt: null,
  ...change,
});

/**
 * A runtime config with the fixture insider and the authorization server
 * on over `grantDir`.
 *
 * @param grantDir - The grant folder.
 * @param overrides - More runtime config.
 * @returns The config.
 */
export const grantConfig = (
  grantDir: string,
  overrides: Partial<RuntimeConfig> = {},
): RuntimeConfig =>
  makeRuntimeConfig({
    extraInsiders: [grantInsider()],
    overrides: {
      publicUrl: 'https://docs.example.com',
      authorizationServer: {
        enabled: true,
        grantDir,
        accessTokenTtlSeconds: 3600,
        grantIdleDays: 30,
        clients: { known: true, allow: [], static: [] },
      },
      ...overrides,
    },
  });

/**
 * A running authorization server over `grantDir`, with no tokens yet.
 *
 * @param grantDir - The grant folder.
 * @returns It.
 */
export async function activeFixture(
  grantDir: string,
): Promise<ActiveAuthorizationServer> {
  return {
    store: await loadGrantStore(grantDir),
    tokens: createAccessTokenTable(),
    rotations: createRecentRotations(),
    pending: createPendingRequests(),
    codes: createAuthorizationCodes(),
    settings: {
      enabled: true,
      grantDir,
      accessTokenTtlSeconds: 3600,
      grantIdleDays: 30,
      clients: { known: true, allow: [], static: [] },
    },
  };
}
