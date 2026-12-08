/**
 * Upload links (#359; Decisions 97, 105, 113): a key that lets one `fileUpload` request, with no other credential, write one browse path as spelt, until it expires. It is signed with a seed derived from the issuer's own for this purpose alone, over the path, the expiry, the mode (create or replace) and, for replace, the expected hash, so a link opens no other path, mode or version. The issuer's seed decides what ends the link: an MCP key signs with the insider's MCP seed (Rotate MCP key and "Revoke all sessions" end it), a machine key with its own, a browser session with the insider's login seed and its session cut-offs (Rotate share key and "Revoke all sessions", for the insider or for everyone), and a grant as a session does, bound to the grant too, so the link ends with it (spec 3.19 §5.4). When the link is used it resolves to its issuer as that identity stands now: its current scopes, and for an MCP key the MCP fence, are checked again by the access hook. Pure apart from the fence's file system lookups.
 *
 * @packageDocumentation
 */

import { getUrlKey } from '@karmaniverous/jeeves-server-core';

import type { ResolvedInsider, RuntimeConfig } from '../config/types.js';
import { timingSafeEqual } from '../util/crypto.js';
import { mcpKeyIdentityOf } from './bearer.js';
import type { Identity } from './credentials.js';
import { derivedLinkKey, exactLinkPath } from './derivedSeed.js';
import { liveGrants } from './grantLinks.js';
import { isLive } from './keys.js';
import type { AuthQuery } from './resolve.js';
import { scopeListOf } from './scopeAccess.js';

/** The label the upload-link seed is derived under. */
const UPLOAD_LINK_SEED_LABEL = 'jeeves-server:upload-link';

/** The label a grant's upload-link seed is derived under. */
const GRANT_UPLOAD_LINK_SEED_LABEL = 'jeeves-server:grant-upload-link';

/** What an upload link permits: a new file, or one version replaced. */
export type UploadLinkTerms = {
  /** Browse path (leading `/` optional), as spelt. */
  path: string;
  /** Expiry (Unix ms, as a string). */
  exp: string;
} & (
  | { mode: 'create' }
  | {
      mode: 'replace';
      /** The lowercase hash of the version it replaces. */
      sha256: string;
    }
);

/** The hash a link's terms name: a replace link's, none for a create. */
const shaOf = (terms: UploadLinkTerms): string =>
  terms.mode === 'replace' ? terms.sha256 : '';

/**
 * The query of an upload: credentials plus the replace fields. A field
 * sent twice arrives as an array, so none is trusted to be a string.
 */
export type UploadQuery = AuthQuery & {
  replace?: unknown;
  expectedSha256?: unknown;
};

/**
 * What signs an upload link: a seed, and for a link signed with an
 * insider's login seed the session cut-offs it was issued under, so that
 * "Revoke all sessions" (which moves a cut-off but keeps the login seed)
 * ends it as Rotate share key does (Decision 113).
 */
export interface UploadLinkSigner {
  /** An MCP seed, a machine key's seed or an insider's login seed. */
  seed: string;
  /** The session cut-offs (login-seed links only; else empty). */
  cutoff: string;
  /** The grant a link minted through one is bound to (spec 3.19 §5.4). */
  grantId?: string;
}

/**
 * The session cut-offs of an insider: the server-wide one and its own,
 * either empty when not set.
 *
 * @param config - Runtime config.
 * @param insider - The insider.
 * @returns Both, joined.
 */
const sessionCutoff = (
  config: RuntimeConfig,
  insider: ResolvedInsider,
): string =>
  `${config.sessionsValidFrom ?? ''}/${insider.sessionsValidFrom ?? ''}`;

/**
 * The key of an upload link.
 *
 * @param signer - What signs it.
 * @param terms - What the link permits.
 * @returns A 32-character hex key.
 */
export function computeUploadLinkKey(
  signer: UploadLinkSigner,
  terms: UploadLinkTerms,
): string {
  const signed = `${exactLinkPath(terms.path)}|${terms.exp}|${terms.mode}|${shaOf(terms)}|${signer.cutoff}`;
  return signer.grantId === undefined
    ? derivedLinkKey(signer.seed, UPLOAD_LINK_SEED_LABEL, signed)
    : derivedLinkKey(
        signer.seed,
        GRANT_UPLOAD_LINK_SEED_LABEL,
        `${signed}|${signer.grantId}`,
      );
}

/**
 * The query string of an upload link (after `?`).
 *
 * @param key - Its key.
 * @param terms - What it permits.
 * @returns `k`, `exp`, and for replace `replace=1` and `expectedSha256`.
 */
export function uploadLinkQuery(key: string, terms: UploadLinkTerms): string {
  const replace =
    terms.mode === 'replace' ? `&replace=1&expectedSha256=${terms.sha256}` : '';
  return `k=${key}&exp=${terms.exp}${replace}`;
}

/**
 * The terms a request claims: its path, expiry, mode and hash. Null when
 * the query names no live expiry (digits only, as every key's).
 *
 * @param contentPath - The decoded content path.
 * @param query - The raw query.
 * @returns The terms, or null.
 */
function claimedTerms(
  contentPath: string,
  query: UploadQuery,
): UploadLinkTerms | null {
  const { exp, replace, expectedSha256 } = query as Record<string, unknown>;
  // Each field once: a repeated one is no link (never a server error).
  if (typeof exp !== 'string' || !isLive(exp)) return null;
  if (replace === undefined && expectedSha256 === undefined)
    return { path: contentPath, exp, mode: 'create' };
  if (replace !== '1' || typeof expectedSha256 !== 'string') return null;
  return {
    path: contentPath,
    exp,
    mode: 'replace',
    sha256: expectedSha256.toLowerCase(),
  };
}

/**
 * The identity an upload link resolves to: its issuer, with the scopes it
 * holds now. Machine keys first, then each insider's MCP seed (the insider
 * as an MCP key: its scopes and the MCP fence), then its login seed (the
 * insider, as a key signed with that seed), then each grant that still
 * counts (the grant: its insider's scopes, the MCP fence and its level).
 *
 * @param config - Runtime config.
 * @param contentPath - The decoded content path.
 * @param query - The raw query.
 * @returns The identity, or undefined when the query holds no live upload
 *   link for this path, mode and hash.
 */
export function resolveUploadLinkIdentity(
  config: RuntimeConfig,
  contentPath: string,
  query: UploadQuery,
): Identity | undefined {
  const key = getUrlKey(query);
  const terms = key ? claimedTerms(contentPath, query) : null;
  if (!key || !terms) return undefined;
  const signs = (seed: string, cutoff = '', grantId?: string) =>
    timingSafeEqual(
      key,
      computeUploadLinkKey({ seed, cutoff, grantId }, terms),
    );

  const machine = config.resolvedKeys.find((rk) => signs(rk.seed));
  if (machine)
    return {
      kind: 'machineKey',
      name: machine.name,
      seed: machine.seed,
      scopes: scopeListOf(machine.scopes),
    };
  for (const ri of config.resolvedInsiders) {
    if (!ri.seed) continue;
    if (ri.mcpSeed !== undefined && signs(ri.mcpSeed))
      return mcpKeyIdentityOf(config, ri);
    if (signs(ri.seed, sessionCutoff(config, ri)))
      return {
        kind: 'loginSeedKey',
        name: ri.email,
        email: ri.email,
        seed: ri.seed,
        scopes: scopeListOf(ri.scopes),
      };
  }
  // A link minted through a grant: that grant, while it still counts.
  const bound = liveGrants(config, Date.now()).find(({ grant, insider }) =>
    signs(insider.seed, sessionCutoff(config, insider), grant.id),
  );
  return bound && mcpKeyIdentityOf(config, bound.insider, bound.grant);
}

/**
 * What an identity signs its upload links with: an MCP key, the insider's
 * MCP seed (Decision 105); a browser session, the insider's login seed
 * and its session cut-offs (Decision 113); a machine key, its own seed; a
 * grant, the insider's login seed and session cut-offs, bound to the grant
 * so its links end with it (spec 3.19 §5.4).
 *
 * @param config - Runtime config.
 * @param identity - The issuer.
 * @returns The signer, or undefined when the insider has no such seed.
 */
export function uploadLinkSignerOf(
  config: RuntimeConfig,
  identity: Identity,
): UploadLinkSigner | undefined {
  if (identity.kind === 'machineKey')
    return { seed: identity.seed, cutoff: '' };
  const insider = config.resolvedInsiders.find(
    (ri) => ri.email === identity.email,
  );
  if (!insider) return undefined;
  if (identity.kind === 'mcpKey')
    return insider.mcpSeed === undefined
      ? undefined
      : { seed: insider.mcpSeed, cutoff: '' };
  return {
    seed: identity.seed,
    cutoff: sessionCutoff(config, insider),
    ...(identity.kind === 'grant' ? { grantId: identity.grantId } : {}),
  };
}
