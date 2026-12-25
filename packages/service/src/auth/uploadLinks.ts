/**
 * Upload links (#359; Decisions 97, 105, 113): a key that lets one `fileUpload` request, with no other credential, write one browse path as spelt, until it expires. It is signed with a seed derived from the issuer's own for this purpose alone, over the path, the expiry, the mode (create or replace) and, for replace, the expected hash, so a link opens no other path, mode or version. `issuerLinks.ts` says who a link resolves to and what ends it; the access hook checks that issuer's current scopes again when the link is used. Reads the running authorization server's grants; otherwise pure.
 *
 * @packageDocumentation
 */

import { getUrlKey } from '@karmaniverous/jeeves-server-core';

import type { RuntimeConfig } from '../config/types.js';
import type { Identity } from './credentials.js';
import { exactLinkPath } from './derivedSeed.js';
import {
  issuerLinkKey,
  type LinkLabels,
  type LinkSigner,
  resolveLinkIssuer,
} from './issuerLinks.js';
import { isLive } from './keys.js';
import type { AuthQuery } from './resolve.js';

/** The labels an upload link's seed is derived under. */
const UPLOAD_LINK_LABELS: LinkLabels = {
  own: 'jeeves-server:upload-link',
  grant: 'jeeves-server:grant-upload-link',
};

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
 * The key of an upload link.
 *
 * @param signer - What signs it.
 * @param terms - What the link permits.
 * @returns A 32-character hex key.
 */
export function computeUploadLinkKey(
  signer: LinkSigner,
  terms: UploadLinkTerms,
): string {
  return issuerLinkKey(
    signer,
    UPLOAD_LINK_LABELS,
    `${exactLinkPath(terms.path)}|${terms.exp}|${terms.mode}|${shaOf(terms)}`,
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
 * holds now ({@link resolveLinkIssuer}).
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
  return resolveLinkIssuer(config, key, (signer) =>
    computeUploadLinkKey(signer, terms),
  );
}
