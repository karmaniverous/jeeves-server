/**
 * Export links (Decision 232): a key that lets a request with no other credential download one path in one format (PDF, DOCX, an archive or a diagram) until it expires. Signed as an upload link is (`issuerLinks.ts`), under labels of its own, over the format, the expiry and the path as spelt, so it opens no other path or format, no raw file and no page, and no share or download key is one. It acts as its issuer stands now: the access hook checks those scopes again, and a link an MCP key made renders as that key's own exports do. Reads the running authorization server's grants; otherwise pure.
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

/** The labels an export link's seed is derived under. */
const EXPORT_LINK_LABELS: LinkLabels = {
  own: 'jeeves-server:export-link',
  grant: 'jeeves-server:grant-export-link',
};

/** What an export link permits. */
export interface ExportLinkTerms {
  /** Browse path (leading `/` optional), as spelt. */
  path: string;
  /** The format, as in the link's `format`. */
  format: string;
  /** Expiry (Unix ms, as a string). */
  exp: string;
}

/**
 * The key of an export link.
 *
 * @param signer - What signs it.
 * @param terms - What the link permits.
 * @returns A 32-character hex key.
 */
export const computeExportLinkKey = (
  signer: LinkSigner,
  { path, format, exp }: ExportLinkTerms,
): string =>
  issuerLinkKey(
    signer,
    EXPORT_LINK_LABELS,
    `${format}|${exp}|${exactLinkPath(path)}`,
  );

/**
 * The issuer of the export link a request carries, while the link is good.
 *
 * @param config - Runtime config.
 * @param contentPath - The decoded content path.
 * @param query - The raw query.
 * @returns The issuer, or undefined when the query holds no live link for
 *   this path and format.
 */
export function resolveExportLinkIdentity(
  config: RuntimeConfig,
  contentPath: string,
  query: AuthQuery,
): Identity | undefined {
  const key = getUrlKey(query);
  // A field sent twice arrives as an array: no link.
  const { exp, format } = query as Record<string, unknown>;
  if (!key || typeof exp !== 'string' || !isLive(exp)) return undefined;
  // Letters only, so the terms can be read in one way.
  if (typeof format !== 'string' || !/^[a-z]+$/.test(format)) return undefined;
  return resolveLinkIssuer(config, key, (signer) =>
    computeExportLinkKey(signer, { path: contentPath, format, exp }),
  );
}
