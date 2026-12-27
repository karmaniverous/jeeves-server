/**
 * The access hook (`onRequest`): enforces each catalog entry's access class (`ROUTE_ACCESS`, Decision 8) before the request is parsed, and stores who is calling on the request. It runs only inside the catalog scope (`api/routes.ts`): the entry comes from the route Fastify matched, never from the raw URL, and a route that is no catalog entry fails closed.
 *
 * @remarks
 * One leading `/` of a route path is read as the path without it, and a
 * path that still starts with `/` is `SERVER_INVALID_PATH`; an empty
 * segment is read as none, except on the file and folder operations, where
 * a path not spelt plainly is `SERVER_INVALID_PATH` (`normalizeWildcard`),
 * so the scope check and the handler see one path. Public entries resolve an identity when one is
 * present and never fail on it. The key-exchange and webhook entries verify their machine seed or
 * event key; at `/event` an `X-Jeeves-Event-Key` header, when present, alone names the
 * insider whose MCP key it is (Decision 174), unless their own `deny` covers
 * `/event` (`auth/eventScope.ts`), and an `X-Jeeves-Transcript-Pass` goes
 * before it (`auth/transcriptPass.ts`); on the downloads it names the caller
 * when the request has no other credential (Decision 231). When a request carries `Authorization: Bearer` (Decision 59),
 * that token alone decides who is calling: the session cookie and the URL
 * credentials are ignored (`credentialQuery` is emptied), a token that is
 * neither an insider's MCP key nor a live access token for the entry's
 * resource (`resolveBearerIdentity`; any resource on public entries, which
 * only report who is calling) is `SERVER_UNAUTHORIZED` (anonymous on public
 * entries; on an `mcp`-resource entry with the bearer challenge while the
 * authorization server runs, Decision 153), and there is no
 * share-credential fallback. Every other entry
 * rejects a `..` segment in its decoded content path (either separator),
 * then resolves an identity (an MCP key or access token under a bearer
 * header, else a session, a machine insider key, or the insider-seed insider key where
 * `loginSeedKey`) and refuses what the entry's options don't admit
 * (`refuseIdentity`: `resource` and the level its `kind` needs,
 * `sessionOnly`, `admin`, `noScopedMachineKey`). On content and navigation entries an identity
 * outside its scopes (every scope object must pass)
 * falls back to a valid share credential (as an outsider, with the signer's
 * scopes), else `SERVER_OUT_OF_SCOPE`; an MCP key or a grant never falls back. Without
 * an identity, a `fileUpload` request may carry an upload link
 * (`auth/uploadLinks.ts`): it admits the link's issuer as that identity
 * stands now, scope-checked as any identity is and never falling back.
 * An export may carry an export link (`auth/exportLinks.ts`), which admits
 * its issuer in the same way, or else a share credential.
 * jeeves-tools and `jeeves-admin` (spec 3.22 Designs 3 to 5): `toolsDownload`,
 * and `downloadLink` for one of its files, need the scope `/jeeves-tools`
 * itself (`auth/toolsAccess.ts`) and never fall back; `toolsDownload` also
 * takes a machine key as a bearer token, and a tools link, which admits its
 * issuer (`auth/toolsLinks.ts`).
 * Without an identity, a share credential valid for the content path admits an
 * outsider (`content+insider`: `SERVER_INSIDER_REQUIRED`); otherwise
 * `SERVER_UNAUTHORIZED`. Handlers of `insider` entries check the paths they
 * address against the identity's scopes.
 *
 * @packageDocumentation
 */

import {
  permissionOf,
  SERVER_CATALOG,
} from '@karmaniverous/jeeves-server-core';
import type { FastifyInstance, FastifyRequest } from 'fastify';

import { isAdminIdentity } from '../auth/admin.js';
import { bearerToken } from '../auth/bearer.js';
import {
  type Identity,
  machineSeedFor,
  type ShareGrant,
  verifyShareCredential,
} from '../auth/credentials.js';
import { EVENT_KEY_HEADER, eventInsiderFor } from '../auth/eventInsider.js';
import { eventKeyFor } from '../auth/eventKeys.js';
import { maySendEvents } from '../auth/eventScope.js';
import { isMcpIdentity } from '../auth/mcpIdentity.js';
import type { AuthQuery } from '../auth/resolve.js';
import {
  canAccessResolved,
  canNavigateResolved,
} from '../auth/resolvedScope.js';
import { scopeListOf } from '../auth/scopeAccess.js';
import { canAccessTools, toolsFileOf } from '../auth/toolsAccess.js';
import { heldPass, TRANSCRIPT_PASS_HEADER } from '../auth/transcriptPass.js';
import { getConfig } from '../config/index.js';
import {
  parseContentRoute,
  requireNoTraversal,
} from '../routes/api/contentRoute.js';
import { INSIDER_REQUIRED_ERROR } from '../routes/api/scopeGuard.js';
import { unauthorizedFor } from '../services/authorizationServer/challenge.js';
import { getRoots, type RootEntry } from '../util/platform.js';
import {
  exportLinkIssuer,
  identityOfBearer,
  identityWithoutBearer,
  linkIssuer,
} from './callerIdentity.js';
import { matchCatalogRequest, normalizeWildcard } from './catalogMatch.js';
import { InsiderRequired, OutOfScope, Unauthorized } from './errors.js';
import { refuseIdentity } from './identityAccess.js';
import { type RouteAccess, routeAccess } from './routeAccess.js';

/**
 * Message of `SERVER_UNAUTHORIZED` for a bearer token that is no MCP key and
 * no live access token for the entry's resource.
 */
export const INVALID_BEARER_ERROR = 'Invalid bearer token';

/**
 * Record an identity on the request.
 *
 * @param request - The request.
 * @param identity - Who is calling.
 */
function admitIdentity(request: FastifyRequest, identity: Identity): void {
  if (request.access) request.access.identity = identity;
  request.accessMode = 'insider';
  request.authSeed = identity.seed;
  request.scopes = identity.scopes;
  if (identity.email !== undefined) request.insiderEmail = identity.email;
  if (identity.keyAge !== undefined) request.keyAge = identity.keyAge;
}

/**
 * Record a share credential on the request, as an outsider.
 *
 * @param request - The request.
 * @param access - The entry's access.
 * @param grant - The verified share credential.
 * @throws `SERVER_INSIDER_REQUIRED` (403) on `content+insider` entries.
 */
function admitOutsider(
  request: FastifyRequest,
  access: RouteAccess,
  grant: ShareGrant,
): void {
  if (access.class === 'content+insider')
    throw new InsiderRequired(INSIDER_REQUIRED_ERROR);
  request.accessMode = 'outsider';
  request.authSeed = grant.seed;
  request.scopes = scopeListOf(grant.scopes);
  request.authMatchedPath = grant.matchedPath;
  if (grant.deepShareParams) request.deepShareParams = grant.deepShareParams;
}

/**
 * True when the identity's scopes allow the entry's content path, as spelt
 * and as it resolves on disk: navigation admits non-denied ancestors of
 * allowed paths, content needs the path itself.
 */
function scopesAllow(
  access: RouteAccess,
  contentPath: string,
  identity: Identity,
  rootsOf: () => RootEntry[],
): boolean {
  return access.class === 'navigation'
    ? canNavigateResolved(contentPath, identity.scopes, rootsOf)
    : canAccessResolved(contentPath, identity.scopes, rootsOf);
}

/**
 * Enforce the access class of the catalog entry a request addresses.
 *
 * @param request - The request.
 * @throws `SERVER_INVALID_PATH` (400, also for a route path that starts
 *   with `//`, or an operation's not spelt plainly), `SERVER_UNAUTHORIZED` (401, also for a
 *   bearer token that is no credential for the entry),
 *   `SERVER_FORBIDDEN`, `SERVER_OUT_OF_SCOPE` or `SERVER_INSIDER_REQUIRED`
 *   (403), per the access model; a plain error (masked 500) when the
 *   route is no catalog entry.
 */
export function authorizeRequest(request: FastifyRequest): void {
  normalizeWildcard(request);
  const match = matchCatalogRequest(request);
  const access = routeAccess(match.name);
  request.access = { entry: match.name, class: access.class };
  const config = getConfig();
  // Before validation: the query as sent. Kept for handlers that re-check
  // a credential (authStatus); the validated query has none.
  const query = (request.query ?? {}) as AuthQuery;
  request.credentialQuery = query;

  if (access.class === 'machineSeed') {
    const key = machineSeedFor(config, request.headers['x-api-key']);
    request.access.keyName = key.name;
    request.authSeed = key.seed;
    return;
  }
  if (access.class === 'eventKey') {
    // A transcript pass goes before every other credential, and one that is
    // no longer good is refused: the key beside it can be someone else's.
    const pass = request.headers[TRANSCRIPT_PASS_HEADER];
    if (pass !== undefined) {
      request.transcriptPass = heldPass(config, pass, Date.now());
      request.access.keyName = request.transcriptPass.connector.email;
      return;
    }
    // An insider's MCP key in `X-Jeeves-Event-Key` decides alone: `k` is
    // ignored and an unknown key is no fallback to it (Decision 174).
    const header = request.headers[EVENT_KEY_HEADER];
    if (header === undefined) {
      request.access.keyName = eventKeyFor(config, query);
      return;
    }
    request.eventInsider = eventInsiderFor(config, header).email;
    if (!maySendEvents(config, request.eventInsider)) throw new OutOfScope();
    request.access.keyName = request.eventInsider;
    return;
  }
  // A bearer header alone decides who is calling (Decision 59).
  const bearer = bearerToken(request.headers.authorization);
  if (bearer !== undefined) request.credentialQuery = {};
  const identity =
    bearer === undefined
      ? identityWithoutBearer(config, request, access, query)
      : identityOfBearer(config, bearer, access);
  if (access.class === 'public') {
    if (identity) admitIdentity(request, identity);
    return;
  }

  const contentPath = parseContentRoute(match, access)?.path;
  if (contentPath !== undefined) requireNoTraversal(contentPath);

  // On an `mcp`-resource entry the 401 carries the bearer challenge while
  // the authorization server runs (Decision 153).
  if (bearer !== undefined && !identity)
    throw access.resource
      ? unauthorizedFor(config, access.resource, true, INVALID_BEARER_ERROR)
      : new Unauthorized(INVALID_BEARER_ERROR);
  // A file's download link opens the raw route and no other.
  const shareOf = (path: string) =>
    verifyShareCredential(config, path, query, match.name === 'raw');
  const issuer =
    identity === undefined
      ? linkIssuer(config, request, match.name, contentPath, query)
      : undefined;
  const caller = identity ?? issuer;
  if (caller) {
    refuseIdentity(
      access,
      caller,
      permissionOf(SERVER_CATALOG.byName(match.name)),
    );
    const rootsOf = () => getRoots(config.roots);
    // jeeves-tools isn't content: one scope decides, whichever file it is.
    const tools =
      access.tools ??
      (match.name === 'downloadLink' &&
        contentPath !== undefined &&
        toolsFileOf(contentPath, rootsOf) !== undefined);
    if (
      tools
        ? canAccessTools(caller)
        : contentPath === undefined ||
          scopesAllow(access, contentPath, caller, rootsOf)
    ) {
      admitIdentity(request, caller);
      return;
    }
    if (tools || contentPath === undefined || isMcpIdentity(caller) || issuer)
      throw new OutOfScope();
    const grant = shareOf(contentPath);
    if (grant) {
      admitOutsider(request, access, grant);
      return;
    }
    // A person signed in with narrower scopes still opens an export link, as
    // they do a file's.
    const maker = exportLinkIssuer(config, match.name, contentPath, query);
    if (!maker || !scopesAllow(access, contentPath, maker, rootsOf))
      throw new OutOfScope();
    admitIdentity(request, maker);
    return;
  }

  const grant = contentPath === undefined ? undefined : shareOf(contentPath);
  if (!grant) throw new Unauthorized('Unauthorized');
  admitOutsider(request, access, grant);
}

/**
 * Add the access hook to an app (before its routes).
 *
 * @param app - The app.
 */
export function addAccessHook(app: FastifyInstance): void {
  app.addHook('onRequest', (request, reply, done) => {
    try {
      authorizeRequest(request);
    } finally {
      // A cache in front knows not to keep a reply to `Authorization`, but
      // not one, a refusal included, to a header of our own.
      if (
        request.headers[EVENT_KEY_HEADER] !== undefined &&
        request.access !== undefined &&
        routeAccess(request.access.entry).eventKeyHeader
      )
        void reply.header('cache-control', 'private, no-store');
    }
    done();
  });
}

/**
 * True when the caller is an admin ({@link isAdminIdentity}).
 *
 * @param request - The request.
 * @returns Whether it is.
 */
export const isAdmin = (request: FastifyRequest): boolean => {
  const identity = request.access?.identity;
  return identity !== undefined && isAdminIdentity(identity);
};
