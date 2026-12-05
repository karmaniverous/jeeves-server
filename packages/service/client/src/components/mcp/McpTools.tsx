/**
 * The MCP page's pointers for use (next-mcp.md, MCP page): a link to the user guide (`guides/mcp-for-users.md`, its own document page) and the tool list from the code's MCP tool selection, so the page can't drift from what clients get.
 */
import { useMemo } from 'react';
import { Link } from 'react-router-dom';

import { mcpToolRows } from '@/lib/mcpPage';
import { MCP_GUIDE_PATH } from '@/lib/mcpPagePath';

export function McpTools() {
  const tools = useMemo(() => mcpToolRows(), []);

  return (
    <>
      <section className="bg-card border border-border rounded-lg p-4 space-y-2">
        <h2 className="font-semibold">Using Jeeves from your AI client</h2>
        <p className="text-sm">
          What your key can do, what your client does for you, how to get the
          most out of it and how to keep your key safe:{' '}
          <Link
            to={`/${MCP_GUIDE_PATH}`}
            className="text-blue-500 hover:underline"
            data-testid="mcp-guide-link"
          >
            read the user guide
          </Link>
          .
        </p>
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
