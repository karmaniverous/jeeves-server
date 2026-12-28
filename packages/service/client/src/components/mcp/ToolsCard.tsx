/**
 * The Connect page's **Tools** card (next-mcp.md, MCP page): how many tools every client gets, and on request the list, from the code's MCP tool selection, so the page can't drift from what clients get.
 */
import { useMemo } from 'react';

import {
  CardPart,
  DashboardCard,
  Expander,
} from '@/components/mcp/DashboardCard';
import { mcpToolRows } from '@/lib/mcpPage';

export function ToolsCard() {
  const tools = useMemo(() => mcpToolRows(), []);

  return (
    <DashboardCard title="Tools" level={3}>
      <CardPart>
        <p>
          Every client gets the same {tools.length}, for searching, reading,
          writing and moving files within your scopes.
        </p>
        <Expander label={`See all ${String(tools.length)} tools`}>
          <ul
            tabIndex={0}
            aria-label="Tools"
            className="max-h-[60vh] overflow-y-auto border border-border rounded bg-muted/30 divide-y divide-border"
            data-testid="mcp-tools"
          >
            {tools.map((t) => (
              <li key={t.name} className="px-3 py-2">
                <code className="break-all">{t.name}</code>
                <p className="text-muted-foreground">{t.description}</p>
              </li>
            ))}
          </ul>
        </Expander>
      </CardPart>
    </DashboardCard>
  );
}
