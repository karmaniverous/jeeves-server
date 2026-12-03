/**
 * The MCP page (Decision 35; next-mcp.md, MCP page): the insider's MCP key, created on first use from this page, with reveal, copy and rotate; connection settings for each client; the user guide and the tool list. Browser sessions only: the server refuses every other credential, and the page says so.
 */
import { useState } from 'react';

import { StandalonePage } from '@/components/layout/StandalonePage';
import { McpConnections } from '@/components/mcp/McpConnections';
import { McpGuide } from '@/components/mcp/McpGuide';
import { McpKeyCard } from '@/components/mcp/McpKeyCard';
import { useMcpKey } from '@/hooks/useMcpKey';
import { useDocumentTitle } from '@/lib/documentTitle';
import { mcpUrlOrPlaceholder } from '@/lib/mcpPage';
import { MCP_PAGE_PATH } from '@/lib/mcpPagePath';

const breadcrumbs = [{ label: 'MCP', path: MCP_PAGE_PATH }];

export function McpPage() {
  useDocumentTitle(null);
  const { reply, error, busy, rotate } = useMcpKey();
  const [revealed, setRevealed] = useState(false);

  const key = reply?.key ?? null;
  const url = mcpUrlOrPlaceholder(reply?.url ?? null);

  return (
    <StandalonePage breadcrumbs={breadcrumbs}>
      <main className="flex-1 overflow-auto p-4 md:p-6 space-y-4 max-w-4xl w-full mx-auto">
        <h1 className="text-lg font-semibold">MCP</h1>
        {error && (
          <p role="alert" className="text-sm text-red-500">
            {error} Your MCP key is shown only to an insider signed in in the
            browser.
          </p>
        )}
        {busy && !reply && (
          <p className="text-sm text-muted-foreground">Loading…</p>
        )}
        {reply && key && reply.createdAt && (
          <>
            <McpKeyCard
              mcpKey={key}
              createdAt={reply.createdAt}
              url={reply.url}
              revealed={revealed}
              onToggleReveal={() => {
                setRevealed((r) => !r);
              }}
              onRotate={rotate}
              busy={busy}
            />
            <McpConnections url={url} mcpKey={key} revealed={revealed} />
            <McpGuide url={url} mcpKey={key} revealed={revealed} />
          </>
        )}
      </main>
    </StandalonePage>
  );
}
