/**
 * `POST /oauth2/revoke` (RFC 7009; spec 3.19 §6.5; Decisions 142, 156): a form-encoded `token` (access or refresh) ends its whole grant, logged as `grant_revoked` (`client`). A token of another client than the `client_id` sent, an unknown token and one already ended all answer 200 and end nothing, so the answer tells nothing. A missing `token` is `invalid_request`. Reads config; writes the grant store.
 *
 * @packageDocumentation
 */

import type { FastifyInstance } from 'fastify';

import { NotFound } from '../../api/errors.js';
import { getConfig } from '../../config/index.js';
import {
  oauthError,
  oauthErrorReply,
  parseRevokeRequest,
} from '../../services/authorizationServer/protocol/index.js';
import { revokeByToken } from '../../services/authorizationServer/revocation.js';
import { activeAuthorizationServer } from '../../services/authorizationServer/runtime.js';
import { isFormEncoded } from './forms.js';
import { NOT_RUNNING_ERROR } from './pages.js';

/** The revocation endpoint's path. */
export const REVOKE_PATH = '/oauth2/revoke';

/**
 * Register the revoke route.
 *
 * @param app - The OAuth endpoints' scope (it reads form bodies).
 */
export function registerRevokeRoute(app: FastifyInstance): void {
  app.post(REVOKE_PATH, async (request, reply) => {
    const as = activeAuthorizationServer(getConfig());
    if (!as) throw new NotFound(NOT_RUNNING_ERROR);
    if (!isFormEncoded(request))
      return oauthErrorReply(
        reply,
        oauthError('invalid_request', 'the body must be form-encoded'),
      );
    const parsed = parseRevokeRequest(request.body);
    if (!parsed.ok) return oauthErrorReply(reply, parsed.error);
    await revokeByToken(
      as,
      parsed.request.token,
      parsed.request.clientId,
      Date.now(),
    );
    return reply
      .code(200)
      .header('cache-control', 'no-store')
      .header('pragma', 'no-cache')
      .send();
  });
}
