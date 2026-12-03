/**
 * The MCP page's key (Decision 35; next-mcp.md, MCP page): read it on open and, when the insider has none, create it from the page (`mcpKeyCreate`: the server never writes config on a plain page load); rotate it on request. Calls go through `client`, so a caller without a browser session gets a message instead of a sign-in redirect loop.
 */
import { useCallback, useEffect, useState } from 'react';

import type { ServerResponse } from '@karmaniverous/jeeves-server-core';

import { client } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';

/** The key as the server answers it. */
export type McpKeyReply = ServerResponse<'mcpKey'>;

/** The hook's state, and the rotation. */
export interface McpKeyState {
  /** The key reply, once loaded. */
  reply: McpKeyReply | null;
  /** Why loading or rotating failed, if it did. */
  error: string | null;
  /** A request is running. */
  busy: boolean;
  /** Rotate the key (after the user confirmed). */
  rotate: () => Promise<boolean>;
}

/**
 * Load the caller's MCP key, creating it on first use.
 *
 * @returns The key state.
 */
export function useMcpKey(): McpKeyState {
  const [reply, setReply] = useState<McpKeyReply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const current = await client.mcpKey();
      return current.key === null ? client.mcpKeyCreate() : current;
    };
    load()
      .then((loaded) => {
        if (active) setReply(loaded);
      })
      .catch((e: unknown) => {
        if (active) setError(errorMessage(e, 'Could not load your MCP key.'));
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
    setError(null);
    try {
      setReply(await client.mcpKeyRotate());
      return true;
    } catch (e) {
      setError(errorMessage(e, 'Could not rotate your MCP key.'));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  return { reply, error, busy, rotate };
}
