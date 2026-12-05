/**
 * The MCP page (Decision 35; next-mcp.md, MCP page): the insider's MCP key, created on first use from this page, with reveal, copy and rotate; connection settings for each client; a link to the user guide (its own document page, `McpGuidePage`) and the tool list. Laid out as the document pages are (#356): a contents sidebar beside one reading card that holds the title and the sections as document text, scrolling at the window's edge. Browser sessions only: the server refuses every other credential, and the page says so.
 */
import { useCallback, useRef, useState } from 'react';

import { StandalonePage } from '@/components/layout/StandalonePage';
import { McpConnections } from '@/components/mcp/McpConnections';
import { McpKeyCard } from '@/components/mcp/McpKeyCard';
import { McpTools } from '@/components/mcp/McpTools';
import { scrollToIdInContainer } from '@/components/scrollUtils';
import { TocSidebar } from '@/components/TocSidebar';
import { buildTocTree } from '@/components/tocUtils';
import { useMcpKey } from '@/hooks/useMcpKey';
import { useDocumentTitle } from '@/lib/documentTitle';
import { mcpUrlOrPlaceholder } from '@/lib/mcpPage';
import { MCP_PAGE_PATH } from '@/lib/mcpPagePath';
import { MCP_PAGE_HEADINGS, MCP_PAGE_TITLE } from '@/lib/mcpSections';
import { PROSE_THEME_STYLE, proseCardClass } from '@/lib/proseStyle';

const breadcrumbs = [{ label: 'MCP', path: MCP_PAGE_PATH }];

/** The page's contents: its title, then its sections. */
const TOC = buildTocTree(MCP_PAGE_HEADINGS);

/** The contents never collapse: the page has one level of sections. */
const NONE_COLLAPSED = new Set<string>();
const noToggle = () => undefined;

/** Height of the header above the page's scrolling area (px). */
const TOP_BAR_HEIGHT = 52;

export function McpPage() {
  useDocumentTitle(null);
  const { reply, loadError, rotateError, busy, rotate } = useMcpKey();
  const [revealed, setRevealed] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const scrollTo = useCallback((slug: string) => {
    scrollToIdInContainer(mainRef.current, slug);
  }, []);

  const key = reply?.key ?? null;
  const url = mcpUrlOrPlaceholder(reply?.url ?? null);

  return (
    <StandalonePage breadcrumbs={breadcrumbs}>
      <main ref={mainRef} className="flex-1 overflow-y-auto">
        <div className="flex gap-6 px-4 md:px-6 pt-4 pb-32">
          <TocSidebar
            tree={TOC}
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
              {busy && !reply && (
                <p className="text-muted-foreground">Loading…</p>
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
                    rotateError={rotateError}
                    busy={busy}
                  />
                  <McpConnections url={url} mcpKey={key} revealed={revealed} />
                  <McpTools />
                </>
              )}
            </article>
          </div>
        </div>
      </main>
    </StandalonePage>
  );
}
