/**
 * Links to jeeves-tools and `jeeves-admin` (spec 3.22 Design 5): a key that lets a caller with no credential of its own, such as npm, fetch one of the two files until it expires. Signed as an upload link is (`issuerLinks.ts`), under labels of its own, over the file's name and the expiry, so neither kind of link opens the other's route, and no share or download key opens this one. It counts only while its issuer still has access to `/jeeves-tools`. Reads the running authorization server's grants; otherwise pure.
 *
 * @packageDocumentation
 */

import { getUrlKey } from '@karmaniverous/jeeves-server-core';

import type { RuntimeConfig } from '../config/types.js';
import type { Identity } from './credentials.js';
import {
  issuerLinkKey,
  type LinkLabels,
  type LinkSigner,
  resolveLinkIssuer,
} from './issuerLinks.js';
import { isLive } from './keys.js';
import type { AuthQuery } from './resolve.js';
import { canAccessTools } from './toolsAccess.js';

/** The labels a tools link's seed is derived under. */
const TOOLS_LINK_LABELS: LinkLabels = {
  own: 'jeeves-server:tools-link',
  grant: 'jeeves-server:grant-tools-link',
};

/**
 * The key of a tools link.
 *
 * @param signer - What signs it.
 * @param file - The file's name, as in its address.
 * @param exp - Expiry (Unix ms, as a string).
 * @returns A 32-character hex key.
 */
export const computeToolsLinkKey = (
  signer: LinkSigner,
  file: string,
  exp: string,
): string => issuerLinkKey(signer, TOOLS_LINK_LABELS, `${file}|${exp}`);

/**
 * The issuer of the tools link a request carries, while the link is good.
 *
 * @param config - Runtime config.
 * @param file - The file asked for.
 * @param query - The raw query.
 * @returns The issuer, or undefined when the query holds no link for this
 *   file, or one that expired, was ended, or whose issuer lost access.
 */
export function resolveToolsLinkIdentity(
  config: RuntimeConfig,
  file: string,
  query: AuthQuery,
): Identity | undefined {
  const key = getUrlKey(query);
  const exp: unknown = query.exp;
  if (!key || typeof exp !== 'string' || !isLive(exp)) return undefined;
  const issuer = resolveLinkIssuer(config, key, (signer) =>
    computeToolsLinkKey(signer, file, exp),
  );
  return issuer && canAccessTools(issuer) ? issuer : undefined;
}
