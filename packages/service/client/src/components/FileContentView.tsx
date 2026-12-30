/**
 * Dispatches to the correct viewer based on file type.
 */
import { lazy, Suspense, useEffect, useRef } from 'react';

import { DownloadLink } from '@/components/DownloadLink';

const CodeEditor = lazy(() =>
  import('@/components/CodeEditor').then((m) => ({ default: m.CodeEditor })),
);
const CodeViewer = lazy(() =>
  import('@/components/CodeViewer').then((m) => ({ default: m.CodeViewer })),
);
import { Loading } from '@/components/Loading';
import { MarkdownView } from '@/components/MarkdownView';
import { MermaidViewer } from '@/components/MermaidViewer';
import { PlantUmlViewer } from '@/components/PlantUmlViewer';
import { isRenderable } from '@/components/renderableUtils';
import { scrollToIdInContainer } from '@/components/scrollUtils';
import { SvgViewer } from '@/components/SvgViewer';
import { useScrollAnchor } from '@/hooks/useScrollAnchor';
import type { FileContent } from '@/lib/apiTypes';
import type { DocumentEdits } from '@/lib/documentEdits';
import { pageRawUrl } from '@/lib/pageAuth';
import type { SavedFile } from '@/lib/saveFile';
import { pageCredential } from '@/lib/server';

interface FileContentViewProps {
  reqPath: string;
  file: FileContent | null;
  fileRaw: FileContent | null;
  fileRendered: FileContent | null;
  viewTab: 'rendered' | 'raw';
  editing: boolean;
  setEditing: (editing: boolean) => void;
  proseWidth: 'narrow' | 'medium' | 'wide';
  topBarHeight: number;
  mainRef: React.RefObject<HTMLElement | null>;
  mobileTocOpen: boolean;
  setMobileTocOpen: (open: boolean) => void;
  onSave: (content: string, version: string | undefined) => Promise<SavedFile>;
  edits: DocumentEdits;
  loading: boolean;
}

export function FileContentView({
  reqPath,
  file,
  fileRaw,
  fileRendered,
  viewTab,
  editing,
  setEditing,
  proseWidth,
  topBarHeight,
  mainRef,
  mobileTocOpen,
  setMobileTocOpen,
  onSave,
  edits,
}: FileContentViewProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  useScrollAnchor(mainRef, contentRef);
  const renderable = file ? isRenderable(file) : false;
  const activeTab = renderable ? viewTab : 'raw';
  const fileLoading = !file;
  // With the page's share credential, so it opens in a share-link view.
  const rawUrl = pageRawUrl(reqPath, pageCredential);

  // Scroll to hash on file load, not when it is read again, as after a
  // ticked box.
  const loaded = !!file;
  const rendered = !!fileRendered;
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (hash && loaded) {
      const timer = setTimeout(() => {
        scrollToIdInContainer(mainRef.current, hash);
      }, 100);
      return () => {
        clearTimeout(timer);
      };
    }
  }, [loaded, rendered, mainRef]);

  return (
    <div ref={contentRef} className="px-4 md:px-6 pt-4">
      {/* Loading state */}
      {fileLoading && <Loading className="py-8 justify-center" />}

      {/* Raw view */}
      {(fileRaw ?? file)?.content && activeTab === 'raw' && !editing && (
        <Suspense
          fallback={
            <pre className="rounded-lg overflow-x-auto text-sm border border-border p-4 bg-muted text-foreground">
              <code>{(fileRaw ?? file)!.content!.slice(0, 500)}…</code>
            </pre>
          }
        >
          <CodeViewer
            content={(fileRaw ?? file)!.content!}
            fileName={(fileRaw ?? file)!.fileName}
          />
        </Suspense>
      )}

      {/* Editor: hidden, not removed, on the other tab, with its text and
          what comes of a save. */}
      {editing && (fileRaw ?? file)?.content != null && (
        <div
          hidden={activeTab !== 'raw'}
          style={{ height: `calc(100vh - ${String(topBarHeight + 16)}px)` }}
        >
          <Suspense
            fallback={
              <Loading
                label="Loading editor…"
                className="py-8 justify-center"
              />
            }
          >
            <CodeEditor
              content={(fileRaw ?? file)!.content!}
              fileName={(fileRaw ?? file)!.fileName}
              version={(fileRaw ?? file)!.sha256}
              onSave={onSave}
              onSaved={() => {
                setEditing(false);
              }}
              onCancel={() => {
                setEditing(false);
              }}
            />
          </Suspense>
        </div>
      )}

      {/* Rendering spinner */}
      {!fileRendered &&
        renderable &&
        activeTab === 'rendered' &&
        !fileLoading && (
          <Loading label="Rendering..." className="py-8 justify-center" />
        )}

      {/* Markdown */}
      {fileRendered?.type === 'markdown' &&
        fileRendered.html &&
        activeTab === 'rendered' && (
          <MarkdownView
            fileRendered={fileRendered}
            reqPath={reqPath}
            proseWidth={proseWidth}
            topBarHeight={topBarHeight}
            mainRef={mainRef}
            mobileTocOpen={mobileTocOpen}
            setMobileTocOpen={setMobileTocOpen}
            edits={edits}
          />
        )}

      {/* CSV */}
      {fileRendered?.type === 'csv' &&
        fileRendered.html &&
        activeTab === 'rendered' && (
          <div
            className={`prose prose-sm dark:prose-invert max-w-none ${proseWidth === 'narrow' ? 'max-w-prose mx-auto' : proseWidth === 'medium' ? 'max-w-4xl mx-auto' : ''}`}
          >
            <div
              className="overflow-x-auto"
              dangerouslySetInnerHTML={{ __html: fileRendered.html }}
            />
          </div>
        )}

      {/* SVG: the sanitized `html`, never the raw `content` (Decision 62) */}
      {fileRendered?.type === 'svg' &&
        activeTab === 'rendered' &&
        (fileRendered.html ? (
          <SvgViewer content={fileRendered.html} />
        ) : (
          fileRendered.html === '' && (
            <p className="text-sm text-muted-foreground py-8 text-center">
              This file has no SVG image to show. Its source is on the Raw tab.
            </p>
          )
        ))}

      {/* Mermaid */}
      {fileRendered?.type === 'mermaid' && activeTab === 'rendered' && (
        <MermaidViewer
          html={fileRendered.html ?? null}
          content={fileRendered.content ?? ''}
        />
      )}

      {/* PlantUML */}
      {fileRendered?.type === 'plantuml' && activeTab === 'rendered' && (
        <PlantUmlViewer
          html={fileRendered.html ?? null}
          content={fileRendered.content ?? ''}
        />
      )}

      {/* Image */}
      {file?.type === 'image' && (
        <div className="flex justify-center p-4">
          <img
            src={rawUrl}
            alt={file.fileName}
            className="max-w-full rounded-lg shadow-md"
          />
        </div>
      )}

      {/* Binary download */}
      {file?.type === 'binary' && (
        <div className="text-center p-8">
          <p className="text-muted-foreground mb-4">{file.fileName}</p>
          <DownloadLink href={rawUrl} fileName={file.fileName} />
        </div>
      )}
    </div>
  );
}
