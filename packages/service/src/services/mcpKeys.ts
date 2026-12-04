/**
 * An insider's MCP key (Decisions 33, 35; next-mcp.md, MCP page): read it from the running config, create its seed on first use or rotate it, each in one locked config write that reloads the running config ({@link updateConfigFile}), logging `mcp_key_created` / `mcp_key_rotated` only after the write succeeded. The key is derived from the stored seed (`computeMcpKey`), never stored.
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';

import { computeMcpKey } from '@karmaniverous/jeeves-server-core';

import { findInsider } from '../auth/resolve.js';
import { getConfig } from '../config/index.js';
import {
  insiderEntriesOf,
  insiderEntryKey,
  updateConfigFile,
} from '../util/configPersist.js';
import { logOperationEvent } from './operationEvents.js';

/** A new MCP seed (as the login seed: 32 random bytes, hex). */
export const newMcpSeed = (): string => crypto.randomBytes(32).toString('hex');

/** An insider's MCP key, or nulls when the insider has none. */
export interface McpKeyState {
  /** The key (from the seed), or null. */
  key: string | null;
  /** When the seed was created or last rotated (ISO), or null. */
  createdAt: string | null;
}

/**
 * The insider's MCP key, as the running config holds it.
 *
 * @param email - The insider (any case).
 * @returns The key and its time, or nulls when there is no MCP seed.
 */
export function readMcpKey(email: string): McpKeyState {
  const insider = findInsider(getConfig().resolvedInsiders, email);
  if (!insider?.mcpSeed) return { key: null, createdAt: null };
  return {
    key: computeMcpKey(insider.mcpSeed),
    createdAt: insider.mcpKeyCreatedAt ?? null,
  };
}

/**
 * Write a new MCP seed into the insider's entry, unless `keepExisting` and
 * the entry already has one.
 *
 * @param email - The insider.
 * @param keepExisting - Leave an existing seed alone (create on first use).
 * @returns Whether the entry had a seed, and whether one was written, both
 *   as found under the config lock.
 * @throws As {@link updateConfigFile}; nothing is written then.
 */
async function writeMcpSeed(
  email: string,
  keepExisting: boolean,
): Promise<{ had: boolean; written: boolean }> {
  let had = false;
  let written = false;
  await updateConfigFile((raw) => {
    const insiders = insiderEntriesOf(raw);
    const key = insiderEntryKey(insiders, email);
    const entry = insiders[key];
    had = typeof entry.mcpSeed === 'string' && entry.mcpSeed !== '';
    if (keepExisting && had) return;
    insiders[key] = {
      ...entry,
      mcpSeed: newMcpSeed(),
      mcpKeyCreatedAt: new Date().toISOString(),
    };
    written = true;
  });
  return { had, written };
}

/**
 * Create the insider's MCP key on first use; an existing key is returned
 * as it is, and nothing is written or logged then.
 *
 * @param email - The insider (the actor).
 * @returns The key and its time.
 * @throws As {@link updateConfigFile} (500, or 409 while another write
 *   holds the lock); nothing is logged then.
 */
export async function createMcpKey(email: string): Promise<McpKeyState> {
  const existing = readMcpKey(email);
  if (existing.key) return existing;
  if ((await writeMcpSeed(email, true)).written)
    logOperationEvent({ kind: 'mcp_key_created', actor: email });
  return readMcpKey(email);
}

/**
 * Rotate the insider's MCP key: a new seed (logged as created when there
 * was none).
 * Sessions, the login seed and share links are untouched.
 *
 * @param email - The insider (the actor).
 * @returns The new key and its time.
 * @throws As {@link updateConfigFile}; nothing is logged then.
 */
export async function rotateMcpKey(email: string): Promise<McpKeyState> {
  const { had } = await writeMcpSeed(email, false);
  logOperationEvent({
    kind: had ? 'mcp_key_rotated' : 'mcp_key_created',
    actor: email,
  });
  return readMcpKey(email);
}
