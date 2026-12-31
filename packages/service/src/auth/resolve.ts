/**
 * Unified auth resolution — single function to resolve authentication
 * from any combination of key params, session cookies, and insider seeds.
 *
 * Replaces duplicated auth resolution logic across the access hook, keys, sharing,
 * and auth-status routes.
 */

import { getUrlKey } from '@karmaniverous/jeeves-server-core';
import type { FastifyRequest } from 'fastify';

import type {
  AccessMode,
  ResolvedInsider,
  ResolvedScopes,
  RuntimeConfig,
} from '../config/types.js';
import { computeInsiderKey, timingSafeEqual } from '../util/crypto.js';
import { formatRelativeTime } from '../util/formatters.js';
import { getRoots } from '../util/platform.js';
import { sameEmail } from '../util/sameEmail.js';
import { verifyKey } from './keys.js';
import { canAccessResolved } from './resolvedScope.js';
import { scopesAt } from './scopeLevels.js';
import {
  COOKIE_NAME,
  issuedBefore,
  sessionIssuedAt,
  verifySessionCookie,
} from './session.js';

interface AuthResult {
  valid: boolean;
  mode?: AccessMode;
  seed?: string;
  scopes?: ResolvedScopes | null;
  email?: string;
  keyAge?: string | null;
  keyName?: string | null;
  matchedPath?: string | null;
  deepShareParams?: { d: string; dirs: string; s: string };
}

const FAIL: AuthResult = { valid: false };

/**
 * Resolve auth from a key parameter (machine API keys + insider outsider keys).
 * Checks both resolvedKeys and resolvedInsiders. A download link's key counts
 * only with `fileLinks`.
 */
export function resolveKeyAuth(
  config: RuntimeConfig,
  urlPath: string,
  key: string | undefined,
  expParam: string | undefined,
  deepParams?: { d: string; dirs: string; s: string },
  fileLinks = false,
): AuthResult {
  if (!key) return FAIL;

  const result = verifyKey(
    config.resolvedKeys,
    urlPath,
    key,
    expParam,
    config.resolvedInsiders,
    deepParams,
    fileLinks,
    (path, scopes) =>
      canAccessResolved(path, scopesAt(scopes, 'read'), () =>
        getRoots(config.roots),
      ),
  );

  if (result.valid) {
    return {
      valid: true,
      mode: result.mode ?? undefined,
      seed: result.seed ?? undefined,
      keyName: result.keyName,
      matchedPath: result.matchedPath,
      scopes: result.scopes,
      deepShareParams: deepParams,
    };
  }

  return FAIL;
}

/**
 * Resolve auth from a key that might be an insider key (derived from seed).
 * Used when we need to match a provided key against insider seeds directly.
 */
export function resolveInsiderKeyAuth(
  config: RuntimeConfig,
  key: string,
): AuthResult {
  // Check machine keys
  for (const rk of config.resolvedKeys) {
    const insiderKey = computeInsiderKey(rk.seed);
    if (timingSafeEqual(key, insiderKey)) {
      return {
        valid: true,
        mode: 'insider',
        seed: rk.seed,
        scopes: rk.scopes,
        keyName: rk.name,
      };
    }
  }

  // Check insider seeds
  for (const ri of config.resolvedInsiders) {
    if (!ri.seed) continue;
    const insiderKey = computeInsiderKey(ri.seed);
    if (timingSafeEqual(key, insiderKey)) {
      return {
        valid: true,
        mode: 'insider',
        seed: ri.seed,
        scopes: ri.scopes,
        email: ri.email,
        keyName: ri.email,
      };
    }
  }

  return FAIL;
}

/**
 * Resolve auth from a session cookie.
 * Returns insider auth if the session email matches a configured insider with a seed.
 */
export function resolveSessionAuth(
  config: RuntimeConfig,
  request: FastifyRequest,
): AuthResult {
  const { sessionSecret } = config;
  if (!sessionSecret) return FAIL;

  const cookieValue = (request.cookies as Record<string, string> | undefined)?.[
    COOKIE_NAME
  ];
  if (!cookieValue) return FAIL;

  const session = verifySessionCookie(cookieValue, sessionSecret);
  if (!session) return FAIL;

  // Revocation cut-offs (Decision 36): server-wide, then the insider's own.
  const iat = sessionIssuedAt(session);
  if (issuedBefore(iat, config.sessionsValidFrom)) return FAIL;

  const insider = findInsider(config.resolvedInsiders, session.email);
  if (!insider?.seed) return FAIL;
  if (issuedBefore(iat, insider.sessionsValidFrom)) return FAIL;

  return {
    valid: true,
    mode: 'insider',
    seed: insider.seed,
    scopes: insider.scopes,
    email: insider.email,
    keyAge: insider.keyCreatedAt
      ? formatRelativeTime(insider.keyCreatedAt)
      : null,
  };
}

/** Query params used for auth resolution on SPA and API routes. */
export interface AuthQuery {
  /** URL auth key (generated name; read both names via `getUrlKey`). */
  k?: string;
  /** Legacy URL auth key name, still accepted. */
  key?: string;
  exp?: string;
  d?: string;
  dirs?: string;
  s?: string;
}

/**
 * Extract deep share params from a parsed query object.
 * Returns undefined when no deep share context is present.
 *
 * A stack never contains a space but its alphabet includes `+`, which a
 * query string decodes as a space: links written before stacks were
 * percent-encoded carry it raw, so spaces are read back as `+`.
 */
export function extractDeepParams(
  query: AuthQuery,
): { d: string; dirs: string; s: string } | undefined {
  return query.d !== undefined && query.s !== undefined
    ? { d: query.d, dirs: query.dirs ?? '0', s: query.s.replace(/ /g, '+') }
    : undefined;
}

/**
 * True for a character a browser reads in a URL other than as written: a
 * backslash, read as `/` (so a slash and a backslash before `evil.com` name
 * the host `evil.com`), and the control characters it strips (a tab or a
 * line break between two slashes).
 *
 * @param c - One character.
 * @returns Whether it is one.
 */
const isOddUrlChar = (c: string): boolean => {
  const code = c.charCodeAt(0);
  return c === '\\' || code < 0x20 || code === 0x7f;
};

/**
 * Validate a returnTo redirect target for open-redirect safety.
 * Only allows relative paths starting with a single /, with no backslash
 * and no control character: a browser reads a slash and a backslash as two
 * slashes, another host, an open redirect after a valid magic-link token
 * (T30, #351 owner decision 7).
 * Returns the fallback value for anything else.
 */
export function sanitizeReturnTo(raw: string, fallback = '/browse'): string {
  return raw.startsWith('/') &&
    !raw.startsWith('//') &&
    !Array.from(raw).some(isOddUrlChar)
    ? raw
    : fallback;
}

/**
 * Find a resolved insider by email.
 */
export function findInsider(
  insiders: ResolvedInsider[],
  email: string,
): ResolvedInsider | undefined {
  return insiders.find((i) => sameEmail(i.email, email));
}

/** The SPA gate's answer: the access type and the identity's scopes. */
export interface SpaAccess {
  /** 'insider', 'outsider', or 'none' without valid credentials. */
  type: 'insider' | 'outsider' | 'none';
  /** The identity's scopes; null or absent when unrestricted. */
  scopes?: ResolvedScopes | null;
}

/**
 * Resolve the SPA gate's access for a request, with the identity's scopes.
 *
 * Checks session cookie first, then falls back to key-based auth (handles
 * outsider share links).
 *
 * @param config - Current runtime configuration.
 * @param request - Incoming Fastify request.
 * @returns The access type and scopes.
 */
export function resolveSpaAccess(
  config: RuntimeConfig,
  request: FastifyRequest,
): SpaAccess {
  // Session cookie takes priority
  const sessionResult = resolveSessionAuth(config, request);
  if (sessionResult.valid && sessionResult.mode) {
    return { type: sessionResult.mode, scopes: sessionResult.scopes };
  }

  // Key param fallback — handles outsider share links
  const query = request.query as AuthQuery;
  const deepParams = extractDeepParams(query);
  let urlPath = request.url.split('?')[0];
  if (urlPath.startsWith('/browse')) {
    urlPath = urlPath.substring('/browse'.length) || '/';
  } else if (urlPath.startsWith('/runner')) {
    urlPath = urlPath.substring('/runner'.length) || '/';
  }
  const keyResult = resolveKeyAuth(
    config,
    urlPath,
    getUrlKey(query),
    query.exp,
    deepParams,
  );
  if (keyResult.valid && keyResult.mode) {
    return { type: keyResult.mode, scopes: keyResult.scopes };
  }

  return { type: 'none' };
}
