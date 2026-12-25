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
        'Every app you connected without a key (Connected apps, on the Connect page) is disconnected, with the links it was given; connect it again to use it.',
        'This browser stays signed in.',
        'Share links, machine keys and the download links to your files minted with your MCP key are untouched: those links keep working until they expire. If links may have leaked, use Rotate share key as well.',
      ]
    : [
        'Every insider is signed out, on every device.',
        "Every insider's MCP key is rotated: everyone's MCP clients disconnect until each insider collects a new key.",
        "Every insider's connected apps (those connected without a key) are disconnected, with the links they were given.",
        'This browser stays signed in.',
        "Share links, machine keys (the plugin's included) and the download links to people's files minted with MCP keys are untouched: those links keep working until they expire. If links may have leaked, use Rotate share key as well.",
      ];
}

/**
 * What the dialog says once the revocation is done (T9a): which sessions
 * ended, and that the new MCP key is on the Connect page.
 *
 * @param target - What was revoked.
 * @returns The message.
 */
export function revokeSuccessMessage(target: RevokeTarget): string {
  return target === 'self'
    ? 'Every other session of yours has ended, and your MCP key, if you had one, was rotated. This browser is still signed in. If you use an MCP client, give it your new key from the Connect page.'
    : "Every insider's sessions have ended, and every existing MCP key was rotated. This browser is still signed in. If you use an MCP client, give it your new key from the Connect page.";
}

/** Rotate share key's confirmation text. */
export const ROTATE_SHARE_KEY_DESCRIPTION =
  'Every link you have shared (MCP download links to your files included) and your insider key stop working. Your sessions and MCP key are not affected. This cannot be undone.';
