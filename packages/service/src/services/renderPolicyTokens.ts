/**
 * Export render-policy tokens (next-content-safety.md, Export renders): PDF and DOCX export load the document in Puppeteer with the unscoped `_internal` key, so the export handler stores the requester's {@link RenderPolicy} in memory under a random token that lives for the export's time limit and passes the token on the page URL. Redeeming an unknown or expired token yields the narrowest policy. In-memory state, no I/O.
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';

import { NARROWEST_RENDER_POLICY, type RenderPolicy } from './renderPolicy.js';

/** Live tokens: the policy and when it expires (Unix ms). */
const tokens = new Map<string, { policy: RenderPolicy; expiresAt: number }>();

/** Remove expired tokens. */
function sweep(now: number): void {
  for (const [token, { expiresAt }] of tokens)
    if (expiresAt <= now) tokens.delete(token);
}

/**
 * Store a policy under a new random token.
 *
 * @param policy - The requester's policy.
 * @param ttlMs - How long the token lives (the export's time limit).
 * @param now - The current time (ms).
 * @returns The token (64 hex characters).
 */
export function issueRenderPolicyToken(
  policy: RenderPolicy,
  ttlMs: number,
  now = Date.now(),
): string {
  sweep(now);
  const token = crypto.randomBytes(32).toString('hex');
  tokens.set(token, { policy, expiresAt: now + ttlMs });
  return token;
}

/**
 * The policy a token was issued for.
 *
 * @param token - The token from the page URL.
 * @param now - The current time (ms).
 * @returns Its policy, or the narrowest policy when the token is unknown or expired.
 */
export function redeemRenderPolicyToken(
  token: string,
  now = Date.now(),
): RenderPolicy {
  const entry = tokens.get(token);
  return entry && entry.expiresAt > now
    ? entry.policy
    : NARROWEST_RENDER_POLICY;
}

/**
 * End a token before it expires (its export finished).
 *
 * @param token - The token.
 */
export function revokeRenderPolicyToken(token: string): void {
  tokens.delete(token);
}
