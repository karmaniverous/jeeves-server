/**
 * The MCP page, the insider's dashboard (Decision 35; next-mcp.md, MCP page; spec 3.19 §8.2; spec 3.20 Design 6): **Claude** (installing the instance's plugin and `jeeves-skills`); **other MCP clients** (the MCP key, created on first use from this page, with reveal, copy and rotate; connection settings for each client; the apps that connect without a key); **connected apps**; **your transcripts**; **the instance** (version and health); then a link to the user guide (its own document page, `McpGuidePage`) and the tool list. Laid out as the document pages are (#356): a contents sidebar beside one reading card that holds the title and the sections as document text, scrolling at the window's edge. Browser sessions only: the server refuses every other credential, and the page says so.
 */
import { useCallback, useRef, useState } from 'react';

import { Loading } from '@/components/Loading';
import { StandalonePage } from '@/components/layout/StandalonePage';
import { ClaudeSection } from '@/components/mcp/ClaudeSection';
import { ConnectedApps } from '@/components/mcp/ConnectedApps';
import { InstanceSection } from '@/components/mcp/InstanceSection';
import { McpConnections } from '@/components/mcp/McpConnections';
import { McpKeyCard } from '@/components/mcp/McpKeyCard';
import { McpOAuthConnect } from '@/components/mcp/McpOAuthConnect';
import { McpTools } from '@/components/mcp/McpTools';
import { TranscriptsSection } from '@/components/mcp/TranscriptsSection';
import { scrollToIdInContainer } from '@/components/scrollUtils';
import { TocSidebar } from '@/components/TocSidebar';
import { buildTocTree } from '@/components/tocUtils';
import { useLoaded } from '@/hooks/useLoaded';
import { useMcpKey } from '@/hooks/useMcpKey';
import { useDocumentTitle } from '@/lib/documentTitle';
import { mcpUrlOrPlaceholder } from '@/lib/mcpPage';
import { MCP_PAGE_PATH } from '@/lib/mcpPagePath';
import { MCP_PAGE_HEADINGS, MCP_PAGE_TITLE } from '@/lib/mcpSections';
import { client } from '@/lib/server';
import { PROSE_THEME_STYLE, proseCardClass } from '@/lib/proseStyle';

const breadcrumbs = [{ label: 'MCP', path: MCP_PAGE_PATH }];

/** The page's contents: its title, then its sections. */
const TOC = buildTocTree(MCP_PAGE_HEADINGS);

/** The contents before the sections show (loading, a failed load): the title alone. */
const TITLE_ONLY = buildTocTree(MCP_PAGE_HEADINGS.slice(0, 1));

/** The contents never collapse: the page has one level of sections. */
const NONE_COLLAPSED = new Set<string>();
const noToggle = () => undefined;

/** The dashboard call (stable, for the hook). */
const loadDashboard = () => client.claudeDashboard();

/** Height of the header above the page's scrolling area (px). */
const TOP_BAR_HEIGHT = 52;

export function McpPage() {
  useDocumentTitle(null);
  const { reply, loadError, rotateError, busy, rotate } = useMcpKey();
  const claude = useLoaded(loadDashboard, 'Could not load the Claude plugin.');
  const [revealed, setRevealed] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const scrollTo = useCallback((slug: string) => {
    scrollToIdInContainer(mainRef.current, slug);
  }, []);

  const key = reply?.key ?? null;
  // One condition for the sections and the contents that lead to them.
  const createdAt = key ? reply?.createdAt : null;
  const url = mcpUrlOrPlaceholder(reply?.url ?? null);

  return (
    <StandalonePage breadcrumbs={breadcrumbs}>
      <main ref={mainRef} className="flex-1 overflow-y-auto">
        <div className="flex gap-6 px-4 md:px-6 pt-4 pb-32">
          <TocSidebar
            tree={createdAt ? TOC : TITLE_ONLY}
            collapsed={NONE_COLLAPSED}
            toggleCollapse={noToggle}
            scrollTo={scrollTo}
            topBarHeight={TOP_BAR_HEIGHT}
          />
          <div className="min-w-0 flex-1">
            <article
              className={proseCardClass('medium')}
              style={PROSE_THEME_STYLE}
            >
              <h1 id={MCP_PAGE_TITLE.slug}>{MCP_PAGE_TITLE.text}</h1>
              {loadError && (
                <p role="alert" className="text-red-500">
                  {loadError}
                </p>
              )}
              {/* Claude, the transcripts and the instance load on their own, so
                  a key that fails to load never hides the plugin install. */}
              <ClaudeSection
                dashboard={claude.value}
                loadError={claude.loadError}
              />
              {busy && !reply && <Loading className="not-prose" />}
              {reply && key && createdAt && (
                <>
                  <McpKeyCard
                    mcpKey={key}
                    createdAt={createdAt}
                    url={reply.url}
                    revealed={revealed}
                    onToggleReveal={() => {
                      setRevealed((r) => !r);
                    }}
                    onRotate={rotate}
                    rotateError={rotateError}
                    busy={busy}
                  />
                  <McpConnections url={url} mcpKey={key} revealed={revealed} />
                  <McpOAuthConnect url={url} />
                  <ConnectedApps />
                </>
              )}
              <TranscriptsSection
                transcripts={claude.value?.transcripts ?? null}
              />
              <InstanceSection />
              {reply && key && createdAt && <McpTools />}
            </article>
          </div>
        </div>
      </main>
    </StandalonePage>
  );
}
