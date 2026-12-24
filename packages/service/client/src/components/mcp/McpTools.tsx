/**
 * The Connect page's pointers for use (next-mcp.md, MCP page): as document text (no cards), a link to the user guide (`guides/mcp-for-users.md`, its own document page) and the tool list from the code's MCP tool selection, so the page can't drift from what clients get.
 */
import { useMemo } from 'react';
import { Link } from 'react-router-dom';

import { mcpToolRows } from '@/lib/mcpPage';
import { MCP_GUIDE_PATH } from '@/lib/mcpPagePath';
import { MCP_SECTIONS } from '@/lib/mcpSections';

export function McpTools() {
  const tools = useMemo(() => mcpToolRows(), []);

  return (
    <>
      <section id={MCP_SECTIONS.guide.slug}>
        <h2>{MCP_SECTIONS.guide.text}</h2>
        <p>
          What your key can do, what your client does for you, how to get the
          most out of it and how to keep your key safe:{' '}
          <Link to={`/${MCP_GUIDE_PATH}`} data-testid="mcp-guide-link">
            read the user guide
          </Link>
          .
        </p>
      </section>
      <section id={MCP_SECTIONS.tools.slug}>
        <h2>{MCP_SECTIONS.tools.text}</h2>
        <ul data-testid="mcp-tools">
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
