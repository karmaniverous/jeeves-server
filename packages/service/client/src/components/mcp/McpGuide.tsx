/**
 * The MCP page's instructions for use (next-mcp.md, MCP page): `guides/mcp-for-users.md`, rendered and sanitized by the server (`publicContent`, slug `mcp-for-users`), with this server's URL and the key filled in here (masked until revealed), and the tool list from the code's MCP tool selection.
 */
import { useEffect, useMemo, useState } from 'react';

import { fillGuide, maskKey, mcpToolRows } from '@/lib/mcpPage';
import { client } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';

interface McpGuideProps {
  /** The `/mcp` URL (or its placeholder). */
  url: string;
  /** The key. */
  mcpKey: string;
  /** Whether the key is shown in full. */
  revealed: boolean;
}

export function McpGuide({ url, mcpKey, revealed }: McpGuideProps) {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tools = useMemo(() => mcpToolRows(), []);

  useEffect(() => {
    let active = true;
    client
      .publicContent({ slug: 'mcp-for-users' })
      .then((page) => {
        if (active) setHtml(page.type === 'markdown' ? (page.html ?? '') : '');
      })
      .catch((e: unknown) => {
        if (active) setError(errorMessage(e, 'Could not load the guide.'));
      });
    return () => {
      active = false;
    };
  }, []);

  const filled =
    html === null
      ? null
      : fillGuide(html, {
          mcpUrl: url,
          key: revealed ? mcpKey : maskKey(mcpKey),
        });

  return (
    <>
      <section className="bg-card border border-border rounded-lg p-4">
        {error && (
          <p role="alert" className="text-sm text-red-500">
            {error}
          </p>
        )}
        {filled !== null && (
          <div
            className="prose max-w-none dark:prose-invert"
            data-testid="mcp-guide"
            // Sanitized by the server (Decision 54); the filled values are
            // escaped (fillGuide).
            dangerouslySetInnerHTML={{ __html: filled }}
          />
        )}
      </section>
      <section className="bg-card border border-border rounded-lg p-4 space-y-2">
        <h2 className="font-semibold">The tools your client gets</h2>
        <ul className="text-sm space-y-1" data-testid="mcp-tools">
          {tools.map((t) => (
            <li key={t.name}>
              <code>{t.name}</code>: {t.description}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
