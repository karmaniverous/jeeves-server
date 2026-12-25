/**
 * The contents sidebar of a document-style page (a rendered Markdown file, the Connect page): the heading tree beside the content, sticky, shown from the `lg` breakpoint up.
 */
import { TocSection } from '@/components/TocSection';
import type { TocNode } from '@/components/tocUtils';

/** Props of {@link TocSidebar}. */
interface TocSidebarProps {
  /** The heading tree. */
  tree: TocNode[];
  /** Slugs of the collapsed nodes. */
  collapsed: Set<string>;
  /** Collapse or expand a node. */
  toggleCollapse: (slug: string) => void;
  /** Scroll to a heading. */
  scrollTo: (slug: string) => void;
  /** Height of the bar above the page's scrolling area (px). */
  topBarHeight: number;
}

/** The contents sidebar. */
export function TocSidebar({
  tree,
  collapsed,
  toggleCollapse,
  scrollTo,
  topBarHeight,
}: TocSidebarProps) {
  return (
    <aside
      className="toc-sidebar hidden lg:block w-56 shrink-0"
      style={{ maxHeight: `calc(100vh - ${String(topBarHeight + 32)}px)` }}
    >
      <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
        Contents
      </div>
      <nav className="border-l border-border pl-3">
        {tree.map((node) => (
          <TocSection
            key={node.heading.slug}
            node={node}
            collapsed={collapsed}
            toggleCollapse={toggleCollapse}
            scrollTo={scrollTo}
          />
        ))}
      </nav>
    </aside>
  );
}
