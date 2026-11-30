/**
 * OAuth2 credential routes (insider auth required).
 *
 * GET /api/oauth/status - Check credential existence / expiry
 * GET /api/oauth/token  - Retrieve valid access token (with lazy refresh,
 *   or a forced one with `refresh=true`), with the provider's extra fields
 *
 * A token's lifetime is its `expires_in`, else the provider's
 * `defaultExpiresIn` (#275). Neither route serves a scoped machine key
 * (`ROUTE_ACCESS`, Decisions 28, 29).
 *
 * @packageDocumentation
 */

import type { FastifyRequest } from 'fastify';

import { NotFound, OAuthRefreshFailed } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import type { RuntimeConfig } from '../../config/types.js';
import {
  credentialExists,
  type CredentialFile,
  isExpired,
  publicExtra,
  readCredential,
  refreshCredential,
  remainingSeconds,
  writeCredential,
} from '../../services/oauthCredentialStore.js';
import { credentialPath } from '../../services/oauthState.js';
import { withFileLock } from '../../util/fileMutex.js';
import {
  requireOAuthInsider,
  requireValidCredentialNames,
} from './oauthGuards.js';

/** Query of the credential routes (status, token). */
interface CredentialQuery {
  provider: string;
  account: string;
}

/** A credential's file and its provider's default token lifetime. */
interface CredentialTarget {
  filePath: string;
  defaultExpiresIn: number | undefined;
}

/**
 * Shared preamble of the credential routes: OAuth configured, insider
 * caller, provider and account valid (present: the catalog checks).
 *
 * @param request - The request.
 * @param query - Its validated query.
 * @returns The credential file path and the provider's `defaultExpiresIn`.
 * @throws `SERVER_NOT_CONFIGURED`, `SERVER_UNAUTHORIZED` or
 *   `SERVER_INVALID_REQUEST` (an invalid name).
 */
function resolveCredential(
  request: FastifyRequest,
  { provider, account }: CredentialQuery,
): CredentialTarget {
  const oauth: NonNullable<RuntimeConfig['oauth']> =
    requireOAuthInsider(request);
  requireValidCredentialNames(provider, account);

  return {
    filePath: credentialPath(oauth.credentialDir, provider, account),
    defaultExpiresIn: (
      oauth.providers[provider] as
        NonNullable<RuntimeConfig['oauth']>['providers'][string] | undefined
    )?.defaultExpiresIn,
  };
}

/** Token response body for a credential. */
function tokenBody(cred: CredentialFile, defaultExpiresIn?: number) {
  const extra = publicExtra(cred);
  return {
    access_token: cred.access_token,
    token_type: cred.token_type,
    expires_in_seconds: remainingSeconds(cred, defaultExpiresIn),
    ...(extra ? { extra } : {}),
  };
}

/**
 * Refresh a credential under its file lock. The file is read again under
 * the lock: when another call refreshed it since `seen` was read, that
 * token is used instead of refreshing twice.
 *
 * @throws `SERVER_OAUTH_REFRESH_FAILED` (401) without a refresh token, or
 *   when the provider refuses or can't be reached.
 */
async function refreshUnderLock(
  filePath: string,
  seen: CredentialFile,
): Promise<CredentialFile> {
  return withFileLock(filePath, async () => {
    const cred = await readCredential(filePath);
    if (cred.obtained_at !== seen.obtained_at) return cred;

    const refreshToken = cred.refresh_token;
    if (!refreshToken) throw new OAuthRefreshFailed();
    const refreshed = await refreshCredential(cred, refreshToken).catch(
      (cause: unknown) => {
        throw Object.assign(new OAuthRefreshFailed(), { cause });
      },
    );
    if (!refreshed) throw new OAuthRefreshFailed();
    await writeCredential(filePath, refreshed);
    return refreshed;
  });
}

/** The `oauthStatus` and `oauthToken` handlers. */
export const oauthCredentialHandlers: HandlersFor<
  'oauthStatus' | 'oauthToken'
> = {
  oauthStatus: async ({ query }, request) => {
    const { provider, account } = query;
    const { filePath, defaultExpiresIn } = resolveCredential(request, query);

    const exists = await credentialExists(filePath);

    let expired = false;
    if (exists) {
      try {
        expired = isExpired(await readCredential(filePath), defaultExpiresIn);
      } catch {
        expired = true;
      }
    }

    return ok({ exists, expired, provider, account });
  },
  oauthToken: async ({ query }, request) => {
    const { filePath, defaultExpiresIn } = resolveCredential(request, query);

    if (!(await credentialExists(filePath)))
      throw new NotFound('Credential file not found');

    // An unreadable credential file is a logged, masked 500.
    const cred = await readCredential(filePath);

    // Valid and no refresh asked for: return the token.
    const forced = query.refresh === 'true' || query.refresh === '1';
    if (!forced && !isExpired(cred, defaultExpiresIn))
      return ok(tokenBody(cred, defaultExpiresIn));

    if (!cred.refresh_token) throw new OAuthRefreshFailed();
    return ok(
      tokenBody(await refreshUnderLock(filePath, cred), defaultExpiresIn),
    );
  },
};
