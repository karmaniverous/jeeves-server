/**
 * The consent `POST` (`POST /oauth2/authorize/continue`; spec 3.19 §5.1 points 4-5, §6.5): a form from the consent page is accepted only when `Origin` is the public origin, the session is the same insider the page was shown to, and the request id is still pending; anything else is a 403 page. The request is then consumed, so it is allowed or denied once. Deny goes back with `access_denied`; Allow, with a level no higher than the client asked for, goes back with a single-use code bound to the consent. Every answer to the client carries `state` and `iss`. Reads config.
 *
 * @packageDocumentation
 */

import {
  permissionIncludes,
  permissionSchema,
} from '@karmaniverous/jeeves-server-core';
import type { FastifyInstance, FastifyRequest } from 'fastify';

import { resolveSessionAuth } from '../../auth/resolve.js';
import { getConfig } from '../../config/index.js';
import type { RuntimeConfig } from '../../config/types.js';
import { issuerOf } from '../../services/authorizationServer/metadata.js';
import type { PendingRequest } from '../../services/authorizationServer/pendingRequests.js';
import type { ActiveAuthorizationServer } from '../../services/authorizationServer/runtime.js';
import { activeAuthorizationServer } from '../../services/authorizationServer/runtime.js';
import { CONTINUE_PATH } from './authorize.js';
import { isFormEncoded } from './forms.js';
import { redirectBack, sendErrorPage, sendNotRunning } from './pages.js';

/** The 403 page's text. */
const REFUSED =
  'This answer could not be accepted. Start again from your app, in this browser.';

/** A single form field, or undefined. */
const field = (body: unknown, name: string): string | undefined => {
  const value = (body as Record<string, unknown> | undefined)?.[name];
  return typeof value === 'string' ? value : undefined;
};

/**
 * The pending request a consent form answers: from the public origin, by
 * the insider the page was shown to, still pending.
 *
 * @param as - The running authorization server.
 * @param config - The running config.
 * @param request - The request.
 * @returns Its id, the request and the insider, or undefined when it is
 *   refused.
 */
function consentedRequest(
  as: ActiveAuthorizationServer,
  config: RuntimeConfig,
  request: FastifyRequest,
): { id: string; pending: PendingRequest; insider: string } | undefined {
  if (!isFormEncoded(request)) return undefined;
  if (request.headers.origin !== issuerOf(config)) return undefined;
  const session = resolveSessionAuth(config, request);
  const id = field(request.body, 'request');
  const pending = id === undefined ? undefined : as.pending.get(id);
  if (!session.valid || !session.email || !id || !pending) return undefined;
  const insider = session.email.toLowerCase();
  return pending.insider === insider ? { id, pending, insider } : undefined;
}

/**
 * Register the consent route.
 *
 * @param app - The pages' scope (it reads form bodies).
 */
export function registerConsentRoute(app: FastifyInstance): void {
  app.post(CONTINUE_PATH, async (request, reply) => {
    const config = getConfig();
    const as = activeAuthorizationServer(config);
    const issuer = issuerOf(config);
    if (!as || !issuer) return sendNotRunning(reply);

    const consented = consentedRequest(as, config, request);
    const decision = field(request.body, 'decision');
    const level = permissionSchema.safeParse(field(request.body, 'permission'));
    // Allow takes a level no higher than the client asked for.
    const permission =
      decision === 'allow' &&
      level.success &&
      consented &&
      permissionIncludes(consented.pending.maxPermission, level.data)
        ? level.data
        : undefined;
    if (!consented || (decision !== 'deny' && !permission))
      return sendErrorPage(reply, 403, 'Not accepted', REFUSED);

    const { id, pending, insider } = consented;
    as.pending.consume(id);
    const answer = { state: pending.state, iss: issuer };
    if (!permission)
      return redirectBack(reply, pending.redirectUri, {
        error: 'access_denied',
        error_description: 'the insider denied the request',
        ...answer,
      });
    const code = as.codes.issue(
      {
        clientId: pending.clientId,
        clientName: pending.clientName,
        redirectUri: pending.redirectUri,
        codeChallenge: pending.codeChallenge,
        resource: pending.resource,
        permission,
        insider,
        offlineAccess: pending.offlineAccess,
      },
      Date.now(),
    );
    return redirectBack(reply, pending.redirectUri, { code, ...answer });
  });
}
