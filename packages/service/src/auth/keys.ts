/**
 * Authentication key verification and management.
 *
 * Key model: each configured key is an API key "seed". Insider and outsider
 * keys are derived from seeds via HMAC. Verification iterates all seeds,
 * checking derived keys. Scopes (if present) further restrict which paths
 * a seed grants access to.
 *
 * Directory outsider links: an outsider key generated for a directory path
 * grants access to all descendants. Verification checks the provided key
 * against the requested path AND all ancestor paths. A download link's key
 * (`computeFileLinkKey`) is checked against the requested path alone, as
 * spelt, and only where the caller asks for it (`fileLinks`, the raw route),
 * so it opens exactly its file.
 */

import picomatch from 'picomatch';

import type {
  KeyVerificationResult,
  NormalizedScopes,
  ResolvedInsider,
  ResolvedKey,
  ResolvedScopes,
} from '../config/types.js';
import {
  computeDeepShareKey,
  computeInsiderKey,
  computeOutsiderKeyWithExpiry,
  computePathKey,
  type DeepShareParams,
  timingSafeEqual,
} from '../util/crypto.js';
import { computeFileLinkKey } from './fileLinkKeys.js';
import { atLevel } from './scopeLevels.js';

/**
 * Check whether a path matches a list of scope patterns.
 * Uses picomatch for glob matching — standard glob semantics apply.
 * Use `/**` for recursive matching, `/*` for single-level only.
 */
function pathMatchesPatterns(requestPath: string, patterns: string[]): boolean {
  const normalized = requestPath.toLowerCase().replace(/\/+$/, '');
  const isMatch = picomatch(
    patterns.map((p) => p.toLowerCase().replace(/\/+$/, '')),
    { dot: true },
  );
  return isMatch(normalized);
}

/**
 * Check whether a request path matches normalized scopes (allow/deny).
 *
 * Evaluation order (explicit overrides take highest precedence):
 * 1. If explicitDeny matches → DENIED (overrides named allow)
 * 2. If explicitAllow matches → ALLOWED (overrides named deny)
 * 3. Path must match at least one allow rule AND NOT match any deny rule.
 */
function pathMatchesScopes(
  requestPath: string,
  scopes: NormalizedScopes,
): boolean {
  // Explicit overrides take precedence over named scope patterns
  if (
    scopes.explicitDeny.length > 0 &&
    pathMatchesPatterns(requestPath, scopes.explicitDeny)
  )
    return false;
  if (
    scopes.explicitAllow.length > 0 &&
    pathMatchesPatterns(requestPath, scopes.explicitAllow)
  )
    return true;

  // Standard evaluation: allow AND NOT deny
  if (!pathMatchesPatterns(requestPath, scopes.allow)) return false;
  if (scopes.deny.length > 0 && pathMatchesPatterns(requestPath, scopes.deny))
    return false;
  return true;
}

/**
 * Get the requested path and all ancestor paths.
 * E.g. "/d/projects/foo/bar.md" results in that path plus all ancestors.
 */
function getPathAndAncestors(urlPath: string): string[] {
  const paths = [urlPath];
  let current = urlPath;
  while (current.includes('/')) {
    current = current.substring(0, current.lastIndexOf('/'));
    paths.push(current);
  }
  return paths;
}

/**
 * True when an expiry parameter is a live Unix-ms time, written as digits
 * only. Keys sign `<path>|<exp>`, so an expiry with anything after its
 * digits (`T|E`) would let a key for the path `<p>|T` and expiry `E` open
 * `<p>` with an expiry the signer never chose (T30 review of #351
 * finding 1). Upload links (`uploadLinks.ts`) use the same rule.
 */
export function isLive(expParam: string): boolean {
  return /^\d+$/.test(expParam) && Number(expParam) >= Date.now();
}

/**
 * Check an outsider key against a seed: a download link's key for the exact
 * path only, else a path key for the path or any ancestor (directory links).
 * Returns the matched path if found, or null.
 */
function checkOutsiderKey(
  seed: string,
  urlPath: string,
  providedKey: string,
  expParam: string | undefined,
  deepParams?: { d: string; dirs: string; s: string },
  fileLinks = false,
): string | null {
  // Deep share key check (when d and s params are present)
  if (deepParams) {
    const params: DeepShareParams = {
      depth: parseInt(deepParams.d, 10),
      dirs: deepParams.dirs === '1',
      stack: deepParams.s,
      exp: expParam,
    };
    if (!isNaN(params.depth)) {
      // Check expiry if present
      if (params.exp && !isLive(params.exp)) return null;
      const expectedKey = computeDeepShareKey(seed, urlPath, params);
      if (timingSafeEqual(providedKey, expectedKey)) return urlPath;
    }
    return null; // Deep params present but invalid — don't fall through to legacy
  }

  const live = expParam !== undefined && isLive(expParam);
  // A download link opens exactly its file, as spelt (never an ancestor's)
  if (
    fileLinks &&
    live &&
    timingSafeEqual(providedKey, computeFileLinkKey(seed, urlPath, expParam))
  )
    return urlPath;

  // Legacy outsider key check (no deep params)
  const pathsToCheck = getPathAndAncestors(urlPath);

  for (const checkPath of pathsToCheck) {
    // Check with expiry
    if (live) {
      const expectedKey = computeOutsiderKeyWithExpiry(
        seed,
        checkPath,
        expParam,
      );
      if (timingSafeEqual(providedKey, expectedKey)) return checkPath;
    }

    // Check without expiry
    const expectedKey = computePathKey(seed, checkPath);
    if (timingSafeEqual(providedKey, expectedKey)) return checkPath;
  }

  return null;
}

/**
 * Verify a provided key against all configured seeds and determine access mode.
 *
 * Machine API keys can grant both insider and outsider access.
 * Insider (Google OAuth) seeds can only grant outsider access — they are
 * never valid as insider URL keys.
 *
 * Outsider keys are checked against the requested path and all ancestor
 * paths, enabling directory-level outsider links. A download link's key
 * counts only with `fileLinks`: it opens the raw route and no other.
 *
 * The signer's scopes are checked with `inScope`: by default on the path as
 * spelt and at the level `read`, which is enough only for a path that names
 * no file.
 */
export function verifyKey(
  resolvedKeys: ResolvedKey[],
  urlPath: string,
  providedKey: string | undefined,
  expParam: string | undefined,
  resolvedInsiders: ResolvedInsider[] = [],
  deepParams?: { d: string; dirs: string; s: string },
  fileLinks = false,
  inScope: (urlPath: string, scopes: ResolvedScopes) => boolean = (
    path,
    scopes,
  ) => pathMatchesScopes(path, atLevel(scopes, 'read')),
): KeyVerificationResult {
  const fail: KeyVerificationResult = {
    valid: false,
    mode: null,
    keyName: null,
    seed: null,
    matchedPath: null,
    scopes: null,
  };

  if (!providedKey) return fail;

  // Check machine API keys (insider + outsider access)
  for (const rk of resolvedKeys) {
    // Check insider key (exact only, no ancestor check)
    const insiderKey = computeInsiderKey(rk.seed);
    if (timingSafeEqual(providedKey, insiderKey)) {
      if (rk.scopes && !inScope(urlPath, rk.scopes)) {
        continue;
      }
      return {
        valid: true,
        mode: 'insider',
        keyName: rk.name,
        seed: rk.seed,
        matchedPath: null,
        scopes: rk.scopes,
      };
    }

    // Check outsider key (exact path + ancestors for directory links)
    const machineMatch = checkOutsiderKey(
      rk.seed,
      urlPath,
      providedKey,
      expParam,
      deepParams,
      fileLinks,
    );
    if (machineMatch !== null) {
      if (rk.scopes && !inScope(urlPath, rk.scopes)) {
        continue;
      }
      return {
        valid: true,
        mode: 'outsider',
        keyName: rk.name,
        seed: rk.seed,
        matchedPath: machineMatch,
        scopes: rk.scopes,
      };
    }
  }

  // Check insider seeds for outsider access ONLY (never insider access)
  for (const ri of resolvedInsiders) {
    if (!ri.seed) continue;

    const insiderMatch = checkOutsiderKey(
      ri.seed,
      urlPath,
      providedKey,
      expParam,
      deepParams,
      fileLinks,
    );
    if (insiderMatch !== null) {
      if (ri.scopes && !inScope(urlPath, ri.scopes)) {
        continue;
      }
      return {
        valid: true,
        mode: 'outsider',
        keyName: ri.email,
        seed: ri.seed,
        matchedPath: insiderMatch,
        scopes: ri.scopes,
      };
    }
  }

  return fail;
}

export {
  pathMatchesPatterns as _pathMatchesPatterns,
  pathMatchesScopes as _pathMatchesScopes,
};
