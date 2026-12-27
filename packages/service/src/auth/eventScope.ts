/**
 * Whether an insider may send events of their own to `/event` (server spec 3.23, Design 4; Decision 238): each has an allow on `/event` as if it stood in their own entry's `allow`, then the ordinary rules decide. So only a `deny` in the person's own entry stops them: a named scope's, or one inside the entry's inline `scopes`, loses to an entry's own `allow`. It holds for transcripts and records alike, with a key, a pass or a connector. Machine keys and webhook links aren't insiders and are checked elsewhere (`eventKeys.ts`). Pure.
 *
 * @packageDocumentation
 */

import { EventsDenied } from '../api/errors.js';
import type { RuntimeConfig } from '../config/types.js';
import { EVENT_KEY_PATH } from './eventKeys.js';
import { findInsider } from './resolve.js';
import { canAccessPath, scopeListOf } from './scopeAccess.js';

/**
 * Whether an insider may send events.
 *
 * @param config - The insiders.
 * @param email - The insider's email.
 * @returns False when their own `deny` covers `/event`, or they aren't in the
 *   config any more.
 */
export function maySendEvents(
  config: Pick<RuntimeConfig, 'resolvedInsiders'>,
  email: string,
): boolean {
  const insider = findInsider(config.resolvedInsiders, email);
  if (!insider) return false;
  const { scopes } = insider;
  return canAccessPath(
    EVENT_KEY_PATH,
    scopeListOf(
      scopes && {
        ...scopes,
        explicitAllow: [...scopes.explicitAllow, EVENT_KEY_PATH],
      },
    ),
  );
}

/**
 * Refuse an insider who may not send events.
 *
 * @param config - The insiders.
 * @param email - The insider's email.
 * @throws `SERVER_OUT_OF_SCOPE` (403) when they may not ({@link maySendEvents}).
 */
export function requireMaySend(
  config: Pick<RuntimeConfig, 'resolvedInsiders'>,
  email: string,
): void {
  if (!maySendEvents(config, email)) throw new EventsDenied();
}
