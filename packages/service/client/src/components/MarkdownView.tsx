/**
 * Markdown rendered view with collapsible TOC sidebar.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';

import { BlockHoverControls } from '@/components/BlockHoverControls';
import { initEmbeddedDiagramPanzoom } from '@/components/EmbeddedDiagramPanzoom';
import { initInlineSvgPanzoom } from '@/components/InlineSvgPanzoom';
import { initLazyDiagrams } from '@/components/LazyDiagram';
import { TocSection } from '@/components/TocSection';
import { TocSidebar } from '@/components/TocSidebar';
import { buildTocTree } from '@/components/tocUtils';
import { useCollapsed } from '@/hooks/useCollapsed';
import { useTaskCheckboxes } from '@/hooks/useTaskCheckboxes';
import { mayWriteFile } from '@/lib/accessLevel';
import type { FileContent } from '@/lib/apiTypes';
import { initCodeBlockCm6 } from '@/lib/codeBlockCm6';
import type { DocumentEdits } from '@/lib/documentEdits';
import {
  PROSE_THEME_STYLE,
  proseCardClass,
  type ProseWidth,
} from '@/lib/proseStyle';
import { initTableScroll } from '@/lib/tableScroll';
import { useTheme } from '@/lib/theme';

import { scrollToIdInContainer } from './scrollUtils';

interface MarkdownViewProps {
  fileRendered: FileContent;
  reqPath: string;
  proseWidth: ProseWidth;
  topBarHeight: number;
  mainRef: React.RefObject<HTMLElement | null>;
  mobileTocOpen: boolean;
  setMobileTocOpen: (open: boolean) => void;
  edits: DocumentEdits;
}

export function MarkdownView({
  fileRendered,
  reqPath,
  proseWidth,
  topBarHeight,
  mainRef,
  mobileTocOpen,
  setMobileTocOpen,
  edits: { onUndo, onRedo, onError, refetch, ticks },
}: MarkdownViewProps) {
  const [theme] = useTheme();
  const plainCode = new URLSearchParams(window.location.search).has(
    'plain_code',
  );
  const hasHeadings = fileRendered.headings && fileRendered.headings.length > 2;
  const articleRef = useRef<HTMLElement | null>(null);
  const popupOpenRef = useRef(false);

  // Preserve scroll position when content re-renders after a save.
  // A native scroll listener continuously tracks position so we always
  // have the value from before any DOM update. useLayoutEffect restores
  // it after React commits the new HTML via dangerouslySetInnerHTML.
  const savedScrollRef = useRef<number | null>(null);
  useEffect(() => {
    const mainEl = mainRef.current;
    if (!mainEl) return;
    const handleScroll = () => {
      savedScrollRef.current = mainEl.scrollTop;
    };
    mainEl.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      mainEl.removeEventListener('scroll', handleScroll);
    };
  }, [mainRef]);

  useLayoutEffect(() => {
    const mainEl = mainRef.current;
    if (savedScrollRef.current !== null && mainEl) {
      mainEl.scrollTop = savedScrollRef.current;
    }
  }, [fileRendered.html, mainRef]);

  const mayWrite = mayWriteFile(fileRendered);

  // Build TOC tree and collapse state
  const tocTree = useMemo(
    () => (hasHeadings ? buildTocTree(fileRendered.headings!) : []),
    [fileRendered.headings, hasHeadings],
  );

  const { collapsed, toggleCollapse } = useCollapsed();

  const scrollToHeading = useCallback(
    (slug: string) => {
      scrollToIdInContainer(mainRef.current, slug);
    },
    [mainRef],
  );

  const mobileScrollTo = useCallback(
    (slug: string) => {
      scrollToHeading(slug);
      setMobileTocOpen(false);
    },
    [scrollToHeading, setMobileTocOpen],
  );

  // Ctrl+Z / Ctrl+Shift+Z keyboard shortcuts for undo/redo
  useEffect(() => {
    if (!mayWrite) return;
    function handleKeyDown(e: KeyboardEvent) {
      // Suppress when an edit popup or confirm dialog is open
      if (popupOpenRef.current) return;
      // With Shift most browsers send a capital letter.
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
      e.preventDefault();
      if (e.shiftKey) onRedo();
      else onUndo();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [mayWrite, onUndo, onRedo]);

  useTaskCheckboxes(articleRef, fileRendered, reqPath, ticks, onError);

  return (
    <>
      {/* Mobile TOC overlay */}
      {mobileTocOpen && hasHeadings && (
        <>
          <div
            className="lg:hidden fixed inset-0 z-40"
            onClick={() => {
              setMobileTocOpen(false);
            }}
          />
          <div
            className="lg:hidden fixed left-2 right-2 z-50 bg-popover text-popover-foreground border border-border rounded-lg shadow-lg max-h-[60vh] overflow-y-auto px-4 py-3"
            style={{ top: `${String(topBarHeight + 4)}px` }}
          >
            <nav>
              {tocTree.map((node) => (
                <TocSection
                  key={node.heading.slug}
                  node={node}
                  collapsed={collapsed}
                  toggleCollapse={toggleCollapse}
                  scrollTo={mobileScrollTo}
                />
              ))}
            </nav>
          </div>
        </>
      )}

      <div className="flex gap-6">
        {/* Desktop TOC sidebar */}
        {hasHeadings && (
          <TocSidebar
            tree={tocTree}
            collapsed={collapsed}
            toggleCollapse={toggleCollapse}
            scrollTo={scrollToHeading}
            topBarHeight={topBarHeight}
          />
        )}

        {/* Markdown article with hover controls wrapper */}
        <div className="min-w-0 flex-1 relative">
          <article
            ref={(el) => {
              articleRef.current = el;
              if (el) {
                // An export (plain_code) keeps the document's own markup.
                if (!plainCode) {
                  initCodeBlockCm6(el, theme);
                  initTableScroll(el);
                }
                initInlineSvgPanzoom(el);
                initEmbeddedDiagramPanzoom(el);
                initLazyDiagrams(el);
              }
            }}
            className={proseCardClass(proseWidth)}
            style={PROSE_THEME_STYLE}
            dangerouslySetInnerHTML={{ __html: fileRendered.html! }}
            onClick={(e) => {
              const target = e.target as HTMLElement;

              // Handle anchor clicks
              const anchor = target.closest('a');
              const href = anchor?.getAttribute('href');
              if (href?.startsWith('#')) {
                e.preventDefault();
                scrollToIdInContainer(mainRef.current, href.slice(1));
              }
            }}
          />
          <BlockHoverControls
            containerRef={articleRef}
            fileRendered={fileRendered}
            reqPath={reqPath}
            refetch={refetch}
            popupOpenRef={popupOpenRef}
            onError={onError}
          />
        </div>
      </div>
    </>
  );
}
