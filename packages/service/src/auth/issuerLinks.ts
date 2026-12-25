/**
 * Links that act as whoever made them: the upload links (`uploadLinks.ts`) and the links to jeeves-tools and `jeeves-admin` (`toolsLinks.ts`). The issuer's seed decides what ends a link: an MCP key signs with the insider's MCP seed (Rotate MCP key and "Revoke all sessions" end it), a machine key with its own, a browser session with the insider's login seed and its session cut-offs (Rotate share key and "Revoke all sessions", for the insider or for everyone), and a grant as a session does, bound to the grant too, so the link ends with it (spec 3.19 §5.4). When the link is used it resolves to its issuer as that identity stands now. Each kind of link derives its seeds under labels of its own, so none opens another's route. Reads the running authorization server's grants; otherwise pure.
 *
 * @packageDocumentation
 */

import type { ResolvedInsider, RuntimeConfig } from '../config/types.js';
import { timingSafeEqual } from '../util/crypto.js';
import { mcpKeyIdentityOf } from './bearer.js';
import type { Identity } from './credentials.js';
import { derivedLinkKey } from './derivedSeed.js';
import { liveGrants } from './grantLinks.js';
import { scopeListOf } from './scopeAccess.js';

/** The labels one kind of link derives its seeds under. */
export interface LinkLabels {
  /** For a link signed by an insider or a machine key. */
  own: string;
  /** For a link minted through a grant. */
  grant: string;
}

/**
 * What signs a link: a seed, and for a link signed with an insider's login
 * seed the session cut-offs it was issued under, so that "Revoke all
 * sessions" (which moves a cut-off but keeps the login seed) ends it as
 * Rotate share key does (Decision 113).
 */
export interface LinkSigner {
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
 * A link's key.
 *
 * @param signer - What signs it.
 * @param labels - The kind of link's labels.
 * @param terms - What the link permits.
 * @returns A 32-character hex key.
 */
export function issuerLinkKey(
  signer: LinkSigner,
  labels: LinkLabels,
  terms: string,
): string {
  const signed = `${terms}|${signer.cutoff}`;
  return signer.grantId === undefined
    ? derivedLinkKey(signer.seed, labels.own, signed)
    : derivedLinkKey(signer.seed, labels.grant, `${signed}|${signer.grantId}`);
}

/**
 * The identity a link resolves to: its issuer, with the scopes it holds
 * now. Machine keys first, then each insider's MCP seed (the insider as an
 * MCP key), then its login seed (the insider, as a key signed with that
 * seed), then each grant that still counts (the grant, at its level).
 *
 * @param config - Runtime config.
 * @param key - The link's key.
 * @param keyOf - The key a signer gives the terms the request claims.
 * @returns The identity, or undefined when nobody signed it.
 */
export function resolveLinkIssuer(
  config: RuntimeConfig,
  key: string,
  keyOf: (signer: LinkSigner) => string,
): Identity | undefined {
  const signs = (seed: string, cutoff = '', grantId?: string) =>
    timingSafeEqual(key, keyOf({ seed, cutoff, grantId }));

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
 * What an identity signs its links with: an MCP key, the insider's MCP
 * seed (Decision 105); a browser session, the insider's login seed and its
 * session cut-offs (Decision 113); a machine key, its own seed; a grant,
 * the insider's login seed and session cut-offs, bound to the grant so its
 * links end with it (spec 3.19 §5.4).
 *
 * @param config - Runtime config.
 * @param identity - The issuer.
 * @returns The signer, or undefined when the insider has no such seed.
 */
export function linkSignerOf(
  config: RuntimeConfig,
  identity: Identity,
): LinkSigner | undefined {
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
