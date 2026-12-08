/**
 * `POST /oauth2/token` (spec 3.19 §5.1 point 6, §5.2, §6.4, §6.5; Decisions 130, 141, 155): a form-encoded request for either grant type, from a client still allowed (else `invalid_client`, a 400), for a known resource (else `invalid_target`). An authorization code is exchanged for a new grant; a refresh token rotates its grant's tokens, ignoring any `scope` sent; its reply's `scope` is the grant's level and `offline_access`. Answers RFC 6749 bodies with `Cache-Control: no-store`. Reads config; writes the grant store.
 *
 * @packageDocumentation
 */

import type { FastifyInstance } from 'fastify';

import { NotFound } from '../../api/errors.js';
import { getConfig } from '../../config/index.js';
import { isClientAllowed } from '../../services/authorizationServer/clients.js';
import {
  exchangeCode,
  type TokenOutcome,
} from '../../services/authorizationServer/exchange.js';
import { OFFLINE_ACCESS } from '../../services/authorizationServer/metadata.js';
import {
  oauthError,
  oauthErrorReply,
  parseTokenRequest,
  tokenReply,
} from '../../services/authorizationServer/protocol/index.js';
import { refreshGrant } from '../../services/authorizationServer/refresh.js';
import { resourceNamed } from '../../services/authorizationServer/resources.js';
import { activeAuthorizationServer } from '../../services/authorizationServer/runtime.js';
import { isFormEncoded } from './forms.js';
import { NOT_RUNNING_ERROR } from './pages.js';

/** What a refused refresh says, by error. */
const REFRESH_REFUSALS = {
  invalid_grant: 'the refresh token is not valid',
  invalid_target: 'the grant is for another resource',
} as const;

/** The token endpoint's path. */
export const TOKEN_PATH = '/oauth2/token';

/**
 * Register the token route.
 *
 * @param app - The OAuth endpoints' scope (it reads form bodies).
 */
export function registerTokenRoute(app: FastifyInstance): void {
  app.post(TOKEN_PATH, async (request, reply) => {
    const config = getConfig();
    const as = activeAuthorizationServer(config);
    if (!as) throw new NotFound(NOT_RUNNING_ERROR);
    if (!isFormEncoded(request))
      return oauthErrorReply(
        reply,
        oauthError('invalid_request', 'the body must be form-encoded'),
      );
    const parsed = parseTokenRequest(request.body);
    if (!parsed.ok) return oauthErrorReply(reply, parsed.error);
    const token = parsed.request;
    if (!isClientAllowed(as.settings, token.clientId))
      return oauthErrorReply(
        reply,
        oauthError('invalid_client', 'the client may not connect'),
      );
    const resource = resourceNamed(config, token.resource);
    if (!resource)
      return oauthErrorReply(
        reply,
        oauthError('invalid_target', 'the resource is unknown'),
      );

    const now = Date.now();
    let outcome: TokenOutcome;
    if (token.grantType === 'authorization_code')
      outcome = await exchangeCode(
        as,
        config,
        { ...token, resource: resource.id },
        now,
      );
    else {
      const refreshed = await refreshGrant(
        as,
        config,
        token.refreshToken,
        now,
        {
          clientId: token.clientId,
          resource: resource.id,
        },
      );
      outcome = refreshed.ok
        ? {
            ok: true,
            tokens: refreshed.tokens,
            // A refresh token is offline access, whatever the client asked
            // for at consent (which the grant doesn't record): the reply
            // names it rather than a scope narrower than the client holds.
            scope: `${refreshed.tokens.permission} ${OFFLINE_ACCESS}`,
          }
        : {
            ok: false,
            error: oauthError(
              refreshed.error,
              REFRESH_REFUSALS[refreshed.error],
            ),
          };
    }
    if (!outcome.ok) return oauthErrorReply(reply, outcome.error);
    return tokenReply(reply, {
      access_token: outcome.tokens.accessToken,
      token_type: 'Bearer',
      expires_in: outcome.tokens.expiresIn,
      refresh_token: outcome.tokens.refreshToken,
      scope: outcome.scope,
    });
  });
}
