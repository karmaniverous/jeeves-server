/**
 * The Connect user guide as its page shows it (next-mcp.md, MCP page): `guides/mcp-for-users.md`, rendered and sanitized by the server (`publicContent`, slug `mcp-for-users`), with this server's URL and the caller's masked key filled in. The key is only read (`mcpKey`), never created: a caller without a browser session, or without a key yet, gets the guide with its placeholders.
 */
import { useEffect, useMemo, useState } from 'react';

import {
  type PublicContentState,
  usePublicContent,
} from '@/hooks/usePublicContent';
import { fillGuide, guidePageValues, type GuideValues } from '@/lib/mcpPage';
import { client } from '@/lib/server';

/** The guide's `publicContent` slug. */
const MCP_GUIDE_SLUG = 'mcp-for-users';

/**
 * Load the guide and fill it in.
 *
 * @returns The guide's load state; loading until the key is settled too, so the placeholders never flash.
 */
export function useMcpGuide(): PublicContentState {
  const guide = usePublicContent(MCP_GUIDE_SLUG);
  const [values, setValues] = useState<GuideValues | null>(null);

  useEffect(() => {
    let active = true;
    void client
      .mcpKey()
      .then(guidePageValues, () => guidePageValues(null))
      .then((settled) => {
        if (active) setValues(settled);
      });
    return () => {
      active = false;
    };
  }, []);

  const file = useMemo(() => {
    if (!guide.file || !values) return null;
    if (guide.file.type !== 'markdown' || !guide.file.html) return guide.file;
    return { ...guide.file, html: fillGuide(guide.file.html, values) };
  }, [guide.file, values]);

  return {
    file,
    loading: guide.loading || (!guide.error && !values),
    error: guide.error,
  };
}
