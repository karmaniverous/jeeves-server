/**
 * `GET /oauth2/authorize` and `GET /oauth2/authorize/continue` (spec 3.19 §5.1, §6.5; Decisions 132, 133, 141): the authorize request is checked in the order that keeps the server from being misused. The `client_id` and `redirect_uri` must parse; the client must be static or in the allowed set (`clients.allow` plus `KNOWN_CLIENTS`) before its metadata is fetched; the redirect URI must be one it registered. Until then every refusal is an HTML page naming the `client_id`, logged as `grant_refused` and to the service log (Decision 159), never a redirect; a client that passes is logged with what admitted it. After that, errors go back to the redirect URI with `state` and `iss`. A valid request is held as pending (15 minutes) and the browser is sent to the short continue URL, which shows the sign-in page to a browser without a session (sign-in returns there) and the consent page to a signed-in insider, binding the request to them. Reads config; network I/O through the client fetch; logs events.
 *
 * @packageDocumentation
 */

import {
  type Permission,
  permissionSchema,
} from '@karmaniverous/jeeves-server-core';
import type { FastifyInstance, FastifyReply } from 'fastify';

import { capArg } from '../../api/errors.js';
import { isAdminScopes } from '../../auth/admin.js';
import { renderConsentPage } from '../../auth/consentPage.js';
import { resolveSessionAuth } from '../../auth/resolve.js';
import { renderSignInPage } from '../../auth/signInPage.js';
import { getConfig } from '../../config/index.js';
import {
  type ClientRefusalOutcome,
  type ClientRefusalReason,
  logClientOutcome,
} from '../../services/authorizationServer/clientLog.js';
import {
  isClientAllowed,
  resolveClient,
} from '../../services/authorizationServer/clients.js';
import {
  issuerOf,
  SCOPES_SUPPORTED,
} from '../../services/authorizationServer/metadata.js';
import {
  matchRedirectUri,
  oauthError,
  type OAuthErrorBody,
  parseAuthorizeRequest,
} from '../../services/authorizationServer/protocol/index.js';
import {
  resourceById,
  resourceNamed,
} from '../../services/authorizationServer/resources.js';
import { activeAuthorizationServer } from '../../services/authorizationServer/runtime.js';
import { logOperationEvent } from '../../services/operationEvents.js';
import { redirectBack, sendErrorPage, sendNotRunning } from './pages.js';

/** The continue URL, which sign-in returns to. */
export const CONTINUE_PATH = '/oauth2/authorize/continue';

/** The refusal pages' text, by reason. */
const REFUSALS: Record<ClientRefusalReason, string> = {
  notAllowed:
    'is not allowed to connect to this server. An administrator can add it to authorizationServer.clients.allow.',
  metadata:
    'could not be checked: its client metadata document could not be fetched or is not valid.',
  redirect: 'asked to send the answer to an address it did not register.',
};

/**
 * Refuse a request that names no usable `client_id`: an HTML page with the
 * parser's error, nothing logged (there is no client to name).
 *
 * @param reply - The reply.
 * @param error - The parser's error.
 * @returns The sent reply.
 */
const refuseRequest = (
  reply: FastifyReply,
  error: OAuthErrorBody,
): FastifyReply =>
  sendErrorPage(
    reply,
    400,
    'This app could not connect',
    `The request is not valid: ${[error.error, error.error_description].filter(Boolean).join(', ')}.`,
  );

/**
 * Refuse a request whose client or redirect can't be trusted: an HTML page
 * naming the `client_id`, logged as `grant_refused` and to the service log.
 *
 * @param reply - The reply.
 * @param refusal - The `client_id` (sent once) and why; a `metadata` refusal's fetch failure reaches the service log only, never the event or the page (Decision 165).
 * @returns The sent reply.
 */
function refuse(
  reply: FastifyReply,
  refusal: ClientRefusalOutcome,
): FastifyReply {
  logClientOutcome(reply.log, refusal);
  const { clientId, refused: reason } = refusal;
  const named = capArg(clientId);
  logOperationEvent({
    kind: 'grant_refused',
    actor: named,
    clientId: named,
    reason,
  });
  return sendErrorPage(
    reply,
    400,
    'This app could not connect',
    `The app ${named} ${REFUSALS[reason]}`,
  );
}

/**
 * The highest level a request's `scope` names: all three when it names
 * none (Decision 141).
 *
 * @param scopes - The `scope` tokens.
 * @returns The level.
 */
function highestPermission(scopes: readonly string[]): Permission {
  const asked = scopes.flatMap((s) => {
    const level = permissionSchema.safeParse(s);
    return level.success ? [level.data] : [];
  });
  return permissionSchema.options
    .slice()
    .reverse()
    .find((level) => asked.length === 0 || asked.includes(level))!;
}

/**
 * Register the authorize and continue routes.
 *
 * @param app - The pages' scope.
 */
export function registerAuthorizeRoutes(app: FastifyInstance): void {
  app.get('/oauth2/authorize', async (request, reply) => {
    const config = getConfig();
    const as = activeAuthorizationServer(config);
    const issuer = issuerOf(config);
    if (!as || !issuer) return sendNotRunning(reply);

    const parsed = parseAuthorizeRequest(request.query, {
      scopesSupported: SCOPES_SUPPORTED,
    });
    if (!parsed.ok && !parsed.redirectable) {
      // A client_id sent once means the redirect_uri failed: the client is
      // named and logged, as notAllowed when the allow-list doesn't admit it.
      const { clientId } = parsed;
      if (clientId === undefined) return refuseRequest(reply, parsed.error);
      return refuse(reply, {
        clientId,
        refused: isClientAllowed(as.settings, clientId)
          ? 'redirect'
          : 'notAllowed',
      });
    }
    const { clientId, redirectUri } = parsed.ok ? parsed.request : parsed;

    const client = await resolveClient(as.settings, clientId);
    if (!client.ok)
      return refuse(
        reply,
        client.reason === 'metadata'
          ? { clientId, refused: 'metadata', failure: client.failure }
          : { clientId, refused: client.reason },
      );
    if (!matchRedirectUri(redirectUri, client.client.redirectUris))
      return refuse(reply, { clientId, refused: 'redirect' });
    logClientOutcome(reply.log, { clientId, source: client.client.source });

    const state = parsed.ok ? parsed.request.state : parsed.state;
    const back = (error: OAuthErrorBody) =>
      redirectBack(reply, redirectUri, { ...error, state, iss: issuer });
    if (!parsed.ok) return back(parsed.error);
    const resource = resourceNamed(config, parsed.request.resource);
    if (!resource)
      return back(oauthError('invalid_target', 'the resource is unknown'));

    const id = as.pending.store({
      clientId,
      clientName: client.client.name,
      clientHost: client.client.host,
      redirectUri,
      state,
      codeChallenge: parsed.request.codeChallenge,
      resource: resource.id,
      maxPermission: highestPermission(parsed.request.scopes),
    });
    return reply
      .header('cache-control', 'no-store')
      .redirect(`${CONTINUE_PATH}?request=${id}`, 302);
  });

  app.get(CONTINUE_PATH, async (request, reply) => {
    const config = getConfig();
    const as = activeAuthorizationServer(config);
    if (!as) return sendNotRunning(reply);
    const { request: id } = request.query as Record<string, unknown>;
    const pending = typeof id === 'string' ? as.pending.get(id) : undefined;
    // The resource has a URL while the server runs (publicUrl is required).
    const resource = pending && resourceById(config, pending.resource);
    if (typeof id !== 'string' || !pending || !resource)
      return sendErrorPage(
        reply,
        400,
        'This request has expired',
        'The request to connect is unknown or older than 15 minutes. Start again from your app.',
      );

    const session = resolveSessionAuth(config, request);
    const insider = session.valid ? session.email : undefined;
    // Shown to this insider: the consent POST must be theirs.
    if (insider) as.pending.bind(id, insider);
    const page = insider
      ? renderConsentPage({
          requestId: id,
          clientName: pending.clientName,
          clientHost: pending.clientHost,
          redirectUri: pending.redirectUri,
          resourceUrl: resource.url,
          insider,
          unscoped: isAdminScopes(session.scopes),
          maxPermission: pending.maxPermission,
          branding: config.branding,
        })
      : renderSignInPage(request.url, config.authModes, config.branding);
    return reply
      .header('cache-control', 'no-store')
      .type('text/html; charset=utf-8')
      .send(page);
  });
}
