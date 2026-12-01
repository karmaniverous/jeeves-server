/**
 * Session revocation (Decision 36; next-sessions.md): the config change behind `revokeSessions`. **Just for me** writes the insider's `sessionsValidFrom` and rotates their MCP seed (if they have one); **All insiders** writes the server-wide `auth.sessionsValidFrom` (which also covers insiders who never signed in) and rotates every existing MCP seed, creating none. Both happen in one locked config write that reloads the running config ({@link updateConfigFile}); the events are logged only after it succeeded.
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';

import type { revokeSessionsTargetSchema } from '@karmaniverous/jeeves-server-core';
import type { z } from 'zod';

import {
  type ConfigChange,
  insiderEntriesOf,
  insiderEntryKey,
  updateConfigFile,
} from '../util/configPersist.js';
import { logOperationEvent } from './operationEvents.js';

/** Whose sessions end. */
export type RevokeTarget = z.infer<typeof revokeSessionsTargetSchema>;

/** A new MCP seed (as the login seed: 32 random bytes, hex). */
const newMcpSeed = (): string => crypto.randomBytes(32).toString('hex');

/**
 * The config change of a revocation: the cut-off, and a new MCP seed in
 * every affected entry that has one.
 *
 * @param target - `self` or `all`.
 * @param email - The insider revoking.
 * @param revokedAt - The cut-off (ISO), also the new seeds' creation time.
 * @param rotated - Collects the insiders whose MCP seed was rotated (keys
 *   as written in the file).
 * @returns The change.
 */
export function revocationChange(
  target: RevokeTarget,
  email: string,
  revokedAt: string,
  rotated: string[],
): ConfigChange {
  return (raw) => {
    const insiders = insiderEntriesOf(raw);
    const rotate = (key: string) => {
      const entry = insiders[key];
      if (typeof entry.mcpSeed !== 'string' || !entry.mcpSeed) return;
      insiders[key] = {
        ...entry,
        mcpSeed: newMcpSeed(),
        mcpKeyCreatedAt: revokedAt,
      };
      rotated.push(key);
    };

    if (target === 'self') {
      const key = insiderEntryKey(insiders, email);
      insiders[key] = { ...insiders[key], sessionsValidFrom: revokedAt };
      rotate(key);
      return;
    }

    const auth = raw.auth as Record<string, unknown> | undefined;
    raw.auth = { ...auth, sessionsValidFrom: revokedAt };
    Object.keys(insiders).forEach(rotate);
  };
}

/**
 * End sessions and rotate MCP seeds in one locked config write, then log
 * `insider_sessions_revoked` and one `mcp_key_rotated` per rotated key.
 *
 * @param target - `self` or `all`.
 * @param email - The insider revoking (the actor).
 * @returns The cut-off written (ISO).
 * @throws As {@link updateConfigFile} (500, or 409 while another write
 *   holds the lock); nothing is logged then.
 */
export async function revokeSessions(
  target: RevokeTarget,
  email: string,
): Promise<string> {
  const revokedAt = new Date().toISOString();
  const rotated: string[] = [];
  await updateConfigFile(revocationChange(target, email, revokedAt, rotated));

  logOperationEvent({ kind: 'insider_sessions_revoked', actor: email, target });
  for (const key of rotated)
    logOperationEvent({
      kind: 'mcp_key_rotated',
      actor: email,
      ...(key.toLowerCase() === email.toLowerCase()
        ? {}
        : { email: key.toLowerCase() }),
    });
  return revokedAt;
}
