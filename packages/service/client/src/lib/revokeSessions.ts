/**
 * The Revoke all sessions dialog's rules and wording (Decision 36; next-sessions.md): the typed host confirmation of **All insiders**, and what each choice does. Pure.
 */

import type { ServerResponse } from '@karmaniverous/jeeves-server-core';

/** Whose sessions end: `self` (Just for me) or `all` (All insiders). */
export type RevokeTarget = ServerResponse<'revokeSessions'>['target'];

/**
 * Whether the typed confirmation names the host, as the server compares it
 * (case and surrounding spaces aside).
 *
 * @param typed - What the user typed.
 * @param host - The instance's host name.
 * @returns Whether they match.
 */
export const confirmHostMatches = (typed: string, host: string): boolean =>
  typed.trim().toLowerCase() === host.toLowerCase();

/**
 * Whether the dialog may confirm: always for `self`; for `all`, once the
 * host is typed.
 *
 * @param target - The choice.
 * @param typed - The typed confirmation.
 * @param host - The instance's host name.
 * @returns Whether to enable the confirm button.
 */
export const canRevoke = (
  target: RevokeTarget,
  typed: string,
  host: string,
): boolean => target === 'self' || confirmHostMatches(typed, host);

/** What Revoke all sessions does, for the chosen target. */
export function revokeConsequences(target: RevokeTarget): string[] {
  return target === 'self'
    ? [
        'Every session of yours, on every device, ends.',
        'Your MCP key is rotated: connected MCP clients stop working until you give them the new key.',
        'This browser stays signed in.',
        'Share links and machine keys are untouched. If links may have leaked, use Rotate share key as well.',
      ]
    : [
        'Every insider is signed out, on every device.',
        "Every insider's MCP key is rotated: everyone's MCP clients disconnect until each insider collects a new key.",
        'This browser stays signed in.',
        "Share links and machine keys (the plugin's included) are untouched. If links may have leaked, use Rotate share key as well.",
      ];
}

/** Rotate share key's confirmation text. */
export const ROTATE_SHARE_KEY_DESCRIPTION =
  'Every link you have shared (MCP download links included) and your insider key stop working. Your sessions and MCP key are not affected. This cannot be undone.';
