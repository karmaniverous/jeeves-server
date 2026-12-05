/**
 * The MCP page's connection scenarios (next-mcp.md, MCP page): one tab per client from the versioned snippets file (`lib/mcpSnippets.ts`), each filled with the `/mcp` URL and the key, in the site's code viewer (as a code block of a Markdown file): shown masked until the key is revealed, always copied in full. Warns against project-level config files that get committed.
 */
import { useState } from 'react';

import { CodeViewer } from '@/components/CodeViewer';
import { maskKey } from '@/lib/mcpPage';
import { MCP_SECTIONS } from '@/lib/mcpSections';
import { MCP_SNIPPETS, MCP_SNIPPETS_CHECKED } from '@/lib/mcpSnippets';

/** The file extension the code viewer highlights each snippet language by. */
const SNIPPET_EXT = { bash: 'sh', json: 'json', toml: 'toml' } as const;

interface McpConnectionsProps {
  /** The `/mcp` URL (or its placeholder). */
  url: string;
  /** The key. */
  mcpKey: string;
  /** Whether the key is shown in full. */
  revealed: boolean;
}

export function McpConnections({ url, mcpKey, revealed }: McpConnectionsProps) {
  const [selected, setSelected] = useState(MCP_SNIPPETS[0].id);
  const snippet =
    MCP_SNIPPETS.find((s) => s.id === selected) ?? MCP_SNIPPETS[0];
  const shown = snippet.text({
    url,
    key: revealed ? mcpKey : maskKey(mcpKey),
  });

  return (
    <section id={MCP_SECTIONS.connect.slug}>
      <h2>{MCP_SECTIONS.connect.text}</h2>
      <p>
        Keep your key in your <strong>user-level</strong> settings, an
        environment variable or the client&apos;s own prompt, never in a project
        file that gets committed (<code>.mcp.json</code>,{' '}
        <code>.cursor/mcp.json</code>, <code>.vscode/mcp.json</code>). claude.ai
        and ChatGPT web connectors are not supported: they need OAuth and
        connect from the vendor&apos;s cloud.
      </p>
      <div
        role="tablist"
        aria-label="AI clients"
        className="flex flex-wrap gap-1"
      >
        {MCP_SNIPPETS.map((s) => (
          <button
            key={s.id}
            id={`mcp-tab-${s.id}`}
            type="button"
            role="tab"
            aria-controls="mcp-tabpanel"
            aria-selected={s.id === snippet.id}
            className={`px-2 py-1 rounded text-sm border ${
              s.id === snippet.id
                ? 'bg-accent border-border'
                : 'border-transparent hover:bg-accent'
            }`}
            onClick={() => {
              setSelected(s.id);
            }}
          >
            {s.client}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id="mcp-tabpanel"
        aria-labelledby={`mcp-tab-${snippet.id}`}
        className="space-y-2"
      >
        <p>{snippet.where}</p>
        <div className="not-prose my-4" data-testid="mcp-snippet">
          <CodeViewer
            key={`${snippet.id}:${String(revealed)}`}
            content={shown}
            fileName={`snippet.${SNIPPET_EXT[snippet.language]}`}
            copyText={snippet.text({ url, key: mcpKey })}
          />
        </div>
        {snippet.note && <p>{snippet.note}</p>}
        <p className="text-xs text-muted-foreground">
          Checked against{' '}
          <a href={snippet.docs} target="_blank" rel="noreferrer">
            the vendor&apos;s documentation
          </a>{' '}
          on {MCP_SNIPPETS_CHECKED}.
        </p>
      </div>
    </section>
  );
}
