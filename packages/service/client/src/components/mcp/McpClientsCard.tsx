/**
 * The Connect page's **Set up your client** card (next-mcp.md, MCP page; spec 3.19 §8.2; Decisions 150, 166): one tab per client. First those that use the key, from the versioned snippets file (`lib/mcpSnippets.ts`), filled with the `/mcp` URL and the key in the site's code viewer: shown masked until the key is revealed, always copied in full; then the apps that need no key, where each person signs in (`lib/mcpOAuthConnect.ts`; they work where the operator turned the authorization server on). Warns against project-level config files that get committed.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { CodeViewer } from '@/components/CodeViewer';
import {
  DashboardCard,
  ExternalLink,
  LINK_CLASS,
  Steps,
} from '@/components/mcp/DashboardCard';
import { Tabs } from '@/components/Tabs';
import {
  MCP_OAUTH_APPS,
  MCP_OAUTH_CHECKED,
  type McpOAuthApp,
} from '@/lib/mcpOAuthConnect';
import { maskKey } from '@/lib/mcpPage';
import { MCP_GUIDE_PATH } from '@/lib/mcpPagePath';
import {
  MCP_SNIPPETS,
  MCP_SNIPPETS_CHECKED,
  type McpSnippet,
} from '@/lib/mcpSnippets';

/** The file extension the code viewer highlights each snippet language by. */
const SNIPPET_EXT = { bash: 'sh', json: 'json', toml: 'toml' } as const;

/** One tab per client. */
const CLIENT_TABS = [
  ...MCP_SNIPPETS.map(({ id, tab }) => ({ id, label: tab })),
  ...MCP_OAUTH_APPS.map(({ id, app }) => ({ id, label: app })),
];

interface McpClientsCardProps {
  /** The `/mcp` URL (or its placeholder). */
  url: string;
  /** The key. */
  mcpKey: string;
  /** Whether the key is shown in full. */
  revealed: boolean;
}

/** An app each person signs in to. */
function OAuthApp({ app, steps }: McpOAuthApp) {
  return (
    <Steps>
      <p>You sign in. No key needed.</p>
      <ol data-testid="mcp-oauth-steps">
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p>
        It then appears under Connected apps, where you can disconnect it. If{' '}
        {app} says it can&apos;t connect, ask this server&apos;s operator
        whether the authorization server is on.
      </p>
    </Steps>
  );
}

/** A client's settings, with the key. */
function Snippet({
  snippet,
  url,
  mcpKey,
  revealed,
}: McpClientsCardProps & { snippet: McpSnippet }) {
  return (
    <>
      <Steps>
        <p>
          <strong>{snippet.client}:</strong> {snippet.where}
        </p>
      </Steps>
      <div data-testid="mcp-snippet">
        <CodeViewer
          key={`${snippet.id}:${String(revealed)}`}
          content={snippet.text({
            url,
            key: revealed ? mcpKey : maskKey(mcpKey),
          })}
          fileName={`snippet.${SNIPPET_EXT[snippet.language]}`}
          copyText={snippet.text({ url, key: mcpKey })}
        />
      </div>
      {snippet.note && (
        <Steps>
          <p>{snippet.note}</p>
        </Steps>
      )}
      <p className="text-muted-foreground">
        Keep your key in your <strong>user-level</strong> settings, an
        environment variable or the client&apos;s own prompt, never in a project
        file that gets committed.
      </p>
    </>
  );
}

export function McpClientsCard(props: McpClientsCardProps) {
  const [selected, setSelected] = useState(CLIENT_TABS[0].id);
  const app = MCP_OAUTH_APPS.find(({ id }) => id === selected);
  const snippet = MCP_SNIPPETS.find(({ id }) => id === selected);
  const docs = (app ?? snippet)?.docs;

  return (
    <DashboardCard
      title="Set up your client"
      aside={
        <Link
          to={`/${MCP_GUIDE_PATH}`}
          className={LINK_CLASS}
          data-testid="mcp-guide-link"
        >
          MCP user guide
        </Link>
      }
    >
      <Tabs
        tabs={CLIENT_TABS}
        selected={selected}
        onSelect={setSelected}
        label="AI clients"
        idPrefix="mcp-tab"
        panelId="mcp-tabpanel"
      />
      <div
        role="tabpanel"
        id="mcp-tabpanel"
        aria-labelledby={`mcp-tab-${selected}`}
        className="px-4 py-3 space-y-3"
      >
        {app && <OAuthApp {...app} />}
        {snippet && <Snippet snippet={snippet} {...props} />}
        {docs && (
          <p className="text-xs text-muted-foreground">
            Checked against{' '}
            <ExternalLink href={docs}>
              the vendor&apos;s documentation
            </ExternalLink>{' '}
            on {app ? MCP_OAUTH_CHECKED : MCP_SNIPPETS_CHECKED}.
          </p>
        )}
      </div>
    </DashboardCard>
  );
}
