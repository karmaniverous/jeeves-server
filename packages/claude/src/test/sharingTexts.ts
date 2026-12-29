/**
 * What the hooks should tell Claude about saving the conversation, filled in from the templates for the session of `sharingSession.ts`. Test support only.
 *
 * @packageDocumentation
 */

import { TEMPLATES } from '../hooks/text.js';
import { filled } from './filled.js';
import { SESSION_ID } from './hookInputs.js';
import { type Instance, sharingTool } from './sharingSession.js';

/** How a text names an instance's `server_sharing`. */
export const mention = (at: Instance): string => `\`${sharingTool(at)}\``;
/** The inputs a text names on a person's computer, in a folder without a repository. */
export const ARGS = filled(TEMPLATES.sharingArgsNamed, {
  session: SESSION_ID,
  project: '/home/ann/work',
});
/** What to do when the instance isn't connected: tell the person how. */
export const CONNECT = (at: Instance): string =>
  filled(TEMPLATES.sharingNotConnected, { name: at.displayName });

/** The check on an instance. */
export const check = (
  at: Instance,
  otherwise = CONNECT(at),
  args = ARGS,
): string =>
  `${filled(TEMPLATES.sharingCheck, {
    name: at.displayName,
    tool: mention(at),
    args,
  })}\n\n${otherwise}`;

/** How the setting is changed. */
export const standing = (
  at: Instance,
  args = ARGS,
  level = 'session',
): string =>
  filled(TEMPLATES.sharing, {
    name: at.displayName,
    tool: mention(at),
    args,
    level,
    session: SESSION_ID,
  });
