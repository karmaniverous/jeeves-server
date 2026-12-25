/**
 * The Connect page's key (Decision 35; next-mcp.md, MCP page): read it on open and, when the insider has none, create it from the page (`mcpKeyCreate`: the server never writes config on a plain page load); rotate it on request. A create that meets another config write (409, e.g. a second tab creating at once) reads the key again rather than failing. Calls go through `client`, so a caller without a browser session gets a message instead of a sign-in redirect loop.
 */
import type { ServerResponse } from '@karmaniverous/jeeves-server-core';
import { isServerError } from '@karmaniverous/jeeves-server-sdk';
import { useCallback, useEffect, useState } from 'react';

import { client } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';

/** The key as the server answers it. */
export type McpKeyReply = ServerResponse<'mcpKey'>;

/** The hook's state, and the rotation. */
export interface McpKeyState {
  /** The key reply, once loaded. */
  reply: McpKeyReply | null;
  /** Why loading failed, if it did. */
  loadError: string | null;
  /** The load was refused for want of a browser session. */
  noSession: boolean;
  /** Why the last rotation failed, if it did. */
  rotateError: string | null;
  /** A request is running. */
  busy: boolean;
  /** Rotate the key (after the user confirmed); `true` once rotated. */
  rotate: () => Promise<boolean>;
}

/** Attempts at creating the key while another config write holds the file. */
const CREATE_ATTEMPTS = 3;

/** Wait between those attempts. */
const CREATE_RETRY_MS = 300;

/** Said when the key is refused for want of a browser session. */
const SESSION_HINT =
  'Your MCP key is shown only to an insider signed in in the browser.';

/**
 * The caller's key, created when there is none. A 409 (another write holds
 * the config file, such as a create from another tab) is retried after a
 * pause, reading the key first, so a key created meanwhile is returned.
 *
 * @param wait - Pause between attempts (ms).
 * @returns The key reply.
 */
export async function loadOrCreateMcpKey(
  wait = CREATE_RETRY_MS,
): Promise<McpKeyReply> {
  for (let attempt = 1; ; attempt++) {
    const current = await client.mcpKey();
    if (current.key !== null) return current;
    try {
      return await client.mcpKeyCreate();
    } catch (e) {
      const conflict = isServerError(e) && e.code === 'SERVER_CONFLICT';
      if (!conflict || attempt >= CREATE_ATTEMPTS) throw e;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

/**
 * Why the key couldn't be loaded, with a hint when the caller has no
 * browser session.
 *
 * @param e - What the load threw.
 * @returns The message.
 */
function loadErrorMessage(e: unknown): string {
  const message = errorMessage(e, 'Could not load your MCP key.');
  return isNoSession(e) ? `${message}. ${SESSION_HINT}` : message;
}

/** Whether the server refused the caller for want of a browser session. */
const isNoSession = (e: unknown): boolean =>
  isServerError(e) &&
  ['SERVER_UNAUTHORIZED', 'SERVER_FORBIDDEN'].includes(e.code);

/**
 * Load the caller's MCP key, creating it on first use.
 *
 * @returns The key state.
 */
export function useMcpKey(): McpKeyState {
  const [reply, setReply] = useState<McpKeyReply | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [noSession, setNoSession] = useState(false);
  const [rotateError, setRotateError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    let active = true;
    loadOrCreateMcpKey()
      .then((loaded) => {
        if (active) setReply(loaded);
      })
      .catch((e: unknown) => {
        if (!active) return;
        setLoadError(loadErrorMessage(e));
        setNoSession(isNoSession(e));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const rotate = useCallback(async () => {
    setBusy(true);
    setRotateError(null);
    try {
      setReply(await client.mcpKeyRotate());
      return true;
    } catch (e) {
      setRotateError(errorMessage(e, 'Could not rotate your MCP key.'));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  return { reply, loadError, noSession, rotateError, busy, rotate };
}
