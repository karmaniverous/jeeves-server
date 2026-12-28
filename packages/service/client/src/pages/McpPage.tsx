/**
 * The Connect page, the insider's dashboard (Decision 35; next-mcp.md, MCP page; spec 3.20 Design 6; spec 3.23): a tab for each thing that connects, and beside them what applies to every client. **Claude**: the plugins to download, whether conversations are saved here, and the setup for each plan and place. **Other AI clients (MCP)**: the address and the MCP key (created on first use from this page, with reveal, copy and rotate), and each client's settings. **For every client**: connected apps, this instance, the tools. Above them, for an insider with no scopes, why the config file can't be loaded and the config settings that no longer do anything. Browser sessions only: the server refuses every other credential, and the page says so.
 */
import { type ReactNode, useState } from 'react';

import { ErrorBanner } from '@/components/ErrorBanner';
import { StandalonePage } from '@/components/layout/StandalonePage';
import { Loading } from '@/components/Loading';
import { ClaudeSetupCard } from '@/components/mcp/ClaudeSetupCard';
import { ConfigError } from '@/components/mcp/ConfigError';
import { ConnectedApps } from '@/components/mcp/ConnectedApps';
import { DeprecatedSettings } from '@/components/mcp/DeprecatedSettings';
import { InstanceCard } from '@/components/mcp/InstanceCard';
import { McpClientsCard } from '@/components/mcp/McpClientsCard';
import { McpKeyCard } from '@/components/mcp/McpKeyCard';
import { PluginsCard } from '@/components/mcp/PluginsCard';
import { SavingCard } from '@/components/mcp/SavingCard';
import { ToolsCard } from '@/components/mcp/ToolsCard';
import { Tabs } from '@/components/Tabs';
import { useLoaded } from '@/hooks/useLoaded';
import { type McpKeyState, useMcpKey } from '@/hooks/useMcpKey';
import type { ClaudeDashboard } from '@/lib/claudeDashboard';
import { useDocumentTitle } from '@/lib/documentTitle';
import { mcpUrlOrPlaceholder } from '@/lib/mcpPage';
import { MCP_PAGE_PATH } from '@/lib/mcpPagePath';
import { client } from '@/lib/server';

const breadcrumbs = [{ label: 'Connect', path: MCP_PAGE_PATH }];

/** What a reader connects. */
const TABS = [
  { id: 'claude', label: 'Claude' },
  { id: 'mcp', label: 'Other AI clients (MCP)' },
] as const;

type TabId = (typeof TABS)[number]['id'];

/** The id of a tab's panel. */
const panelId = (id: TabId) => `connect-panel-${id}`;

/** The dashboard call (stable, for the hook). */
const loadDashboard = () => client.claudeDashboard();

/** A tab's panel. It stays on the page while hidden, so that what was changed or typed in it is kept. */
function Panel({
  id,
  selected,
  children,
}: {
  id: TabId;
  selected: TabId;
  children: ReactNode;
}) {
  return (
    <div
      role="tabpanel"
      id={panelId(id)}
      aria-labelledby={`connect-tab-${id}`}
      hidden={id !== selected}
      className="space-y-4"
    >
      {children}
    </div>
  );
}

/** Everything about Claude. */
function ClaudePanel({
  dashboard,
  loadError,
}: {
  dashboard: ClaudeDashboard | null;
  loadError: string | null;
}) {
  return (
    <>
      <div className="grid gap-4 items-start md:grid-cols-2">
        <PluginsCard dashboard={dashboard} loadError={loadError} />
        <SavingCard dashboard={dashboard} loadError={loadError} />
      </div>
      {dashboard && <ClaudeSetupCard dashboard={dashboard} />}
    </>
  );
}

/** Everything about clients that connect with the MCP key, or sign in. */
function McpPanel({
  reply,
  loadError,
  rotateError,
  busy,
  rotate,
}: McpKeyState) {
  const [revealed, setRevealed] = useState(false);
  if (loadError) return <ErrorBanner>{loadError}</ErrorBanner>;
  if (!reply?.key || !reply.createdAt) return <Loading />;
  const { key, createdAt, url } = reply;
  return (
    <>
      <McpKeyCard
        mcpKey={key}
        createdAt={createdAt}
        url={url}
        revealed={revealed}
        onToggleReveal={() => {
          setRevealed((r) => !r);
        }}
        onRotate={rotate}
        rotateError={rotateError}
        busy={busy}
      />
      <McpClientsCard
        url={mcpUrlOrPlaceholder(url)}
        mcpKey={key}
        revealed={revealed}
      />
    </>
  );
}

export function McpPage() {
  useDocumentTitle(null);
  const mcpKey = useMcpKey();
  const claude = useLoaded(loadDashboard, 'Could not load the Claude plugin.');
  const [tab, setTab] = useState<TabId>('claude');

  // The server refuses a caller without a browser session everywhere, and the
  // key's reply says so first: until it is in, nothing else reports an error.
  const { reply, loadError, noSession } = mcpKey;
  const sessionKnown = Boolean(reply ?? loadError);

  return (
    <StandalonePage breadcrumbs={breadcrumbs}>
      <main className="flex-1 overflow-auto">
        <div className="max-w-6xl mx-auto p-4 md:p-6 space-y-4">
          <h1 className="text-lg font-semibold">Connect</h1>
          {noSession ? (
            <ErrorBanner>{loadError}</ErrorBanner>
          ) : (
            <>
              <ConfigError error={claude.value?.configError} />
              <DeprecatedSettings settings={claude.value?.deprecatedSettings} />
              <div className="grid gap-4 items-start lg:grid-cols-[minmax(0,1fr)_17rem]">
                <div className="min-w-0 space-y-4">
                  <Tabs
                    tabs={TABS}
                    selected={tab}
                    onSelect={setTab}
                    label="What you are connecting"
                    idPrefix="connect-tab"
                    panelId={panelId}
                    className="border-b border-border"
                  />
                  <Panel id="claude" selected={tab}>
                    <ClaudePanel
                      dashboard={claude.value}
                      loadError={sessionKnown ? claude.loadError : null}
                    />
                  </Panel>
                  <Panel id="mcp" selected={tab}>
                    <McpPanel {...mcpKey} />
                  </Panel>
                </div>
                <aside
                  aria-labelledby="for-every-client"
                  className="min-w-0 space-y-4"
                >
                  <h2
                    id="for-every-client"
                    className="py-2.5 text-sm font-medium text-muted-foreground"
                  >
                    For every client
                  </h2>
                  {sessionKnown && <ConnectedApps />}
                  <InstanceCard />
                  <ToolsCard />
                </aside>
              </div>
            </>
          )}
        </div>
      </main>
    </StandalonePage>
  );
}
