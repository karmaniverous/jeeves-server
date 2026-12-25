/**
 * Markdown rendered view with collapsible TOC sidebar.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { BlockHoverControls } from '@/components/BlockHoverControls';
import { initEmbeddedDiagramPanzoom } from '@/components/EmbeddedDiagramPanzoom';
import { initInlineSvgPanzoom } from '@/components/InlineSvgPanzoom';
import { initLazyDiagrams } from '@/components/LazyDiagram';
import { TocSection } from '@/components/TocSection';
import { TocSidebar } from '@/components/TocSidebar';
import { buildTocTree, findAncestorSlugs } from '@/components/tocUtils';
import { useTaskCheckboxes } from '@/hooks/useTaskCheckboxes';
import { useUndoRedo } from '@/hooks/useUndoRedo';
import type { FileContent } from '@/lib/apiTypes';
import { initCodeBlockCm6 } from '@/lib/codeBlockCm6';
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
  fileRaw: FileContent | null;
  reqPath: string;
  proseWidth: ProseWidth;
  topBarHeight: number;
  mainRef: React.RefObject<HTMLElement | null>;
  mobileTocOpen: boolean;
  setMobileTocOpen: (open: boolean) => void;
  refetch: () => Promise<void>;
}

export function MarkdownView({
  fileRendered,
  fileRaw,
  reqPath,
  proseWidth,
  topBarHeight,
  mainRef,
  mobileTocOpen,
  setMobileTocOpen,
  refetch,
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

  const isInsider = fileRendered.isInsider;
  const currentContent = (fileRaw ?? fileRendered).content ?? '';
  const { handleUndo, handleRedo } = useUndoRedo(
    reqPath,
    currentContent,
    refetch,
  );

  // Build TOC tree and collapse state
  const tocTree = useMemo(
    () => (hasHeadings ? buildTocTree(fileRendered.headings!) : []),
    [fileRendered.headings, hasHeadings],
  );

  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());

  const toggleCollapse = useCallback((slug: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  }, []);

  const scrollToHeading = useCallback(
    (slug: string) => {
      // Auto-expand ancestors if collapsed
      const ancestors = findAncestorSlugs(tocTree, slug);
      if (ancestors.some((a) => collapsed.has(a))) {
        setCollapsed((prev) => {
          const next = new Set(prev);
          for (const a of ancestors) next.delete(a);
          return next;
        });
      }
      scrollToIdInContainer(mainRef.current, slug);
    },
    [tocTree, collapsed, mainRef],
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
    if (!isInsider) return;
    function handleKeyDown(e: KeyboardEvent) {
      // Suppress when an edit popup or confirm dialog is open
      if (popupOpenRef.current) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        void handleUndo();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && e.shiftKey) {
        e.preventDefault();
        void handleRedo();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isInsider, handleUndo, handleRedo]);

  useTaskCheckboxes(articleRef, fileRendered.html, isInsider, reqPath);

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
            fileRaw={fileRaw}
            reqPath={reqPath}
            refetch={refetch}
            popupOpenRef={popupOpenRef}
          />
        </div>
      </div>
    </>
  );
}
