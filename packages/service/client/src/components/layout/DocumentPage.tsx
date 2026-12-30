/**
 * The frame of a document page outside the file browser (README, privacy, terms, the Connect user guide): the shared header with the caller's auth status, and one rendered Markdown document below it, laid out as the file browser shows a Markdown file (contents sidebar, reading card).
 */
import { useRef, useState } from 'react';

import { PageHeader } from '@/components/layout/PageHeader';
import { Loading } from '@/components/Loading';
import { MarkdownView } from '@/components/MarkdownView';
import { useTopBar } from '@/hooks/useTopBar';
import type { BreadcrumbItem, FileContent } from '@/lib/apiTypes';
import type { DocumentEdits } from '@/lib/documentEdits';
import { useTheme } from '@/lib/theme';

/** Props of {@link DocumentPage}. */
interface DocumentPageProps {
  /** The header's breadcrumbs. */
  breadcrumbs: BreadcrumbItem[];
  /** The rendered document, once loaded. */
  file: FileContent | null;
  /** What the document is called in requests (its slug). */
  reqPath: string;
  /** The document is loading. */
  loading: boolean;
  /** Why loading failed, if it did. */
  error: string | null;
}

/** Nothing to edit: a document page's content is fixed. */
const NO_EDITS: DocumentEdits = {
  onUndo: () => undefined,
  onRedo: () => undefined,
  onError: () => undefined,
  refetch: () => Promise.resolve(),
};

/** A page showing one Markdown document. */
export function DocumentPage({
  breadcrumbs,
  file,
  reqPath,
  loading,
  error,
}: DocumentPageProps) {
  const [theme, toggleTheme] = useTheme();
  const [mobileTocOpen, setMobileTocOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const { topBarRef, topBarHeight } = useTopBar();

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div ref={topBarRef} className="fixed top-0 left-0 right-0 z-50">
        <PageHeader
          breadcrumbs={breadcrumbs}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      </div>

      <main
        ref={mainRef}
        className="px-0 pb-32 overflow-y-auto"
        style={{
          marginTop: `${String(topBarHeight)}px`,
          height: `calc(100vh - ${String(topBarHeight)}px)`,
        }}
      >
        {loading && <Loading className="py-8 justify-center" />}

        {error && (
          <div role="alert" className="text-destructive text-sm p-6">
            Failed to load content: {error}
          </div>
        )}

        {file?.type === 'markdown' && file.html && (
          <div className="px-4 md:px-6 pt-4">
            <MarkdownView
              fileRendered={file}
              fileRaw={file}
              reqPath={reqPath}
              proseWidth="medium"
              topBarHeight={topBarHeight}
              mainRef={mainRef}
              mobileTocOpen={mobileTocOpen}
              setMobileTocOpen={setMobileTocOpen}
              edits={NO_EDITS}
            />
          </div>
        )}
      </main>
    </div>
  );
}
