/**
 * Modal popup for editing Markdown blocks or table cells inline.
 */
import { lazy, Suspense, useCallback } from 'react';

import { expectedFor } from '@/components/blockHoverDom';
import { Loading } from '@/components/Loading';
import { server } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';
import { editStep, type SourceText } from '@/lib/undoState';
import { useUndo } from '@/lib/useUndo';

const CodeEditor = lazy(() =>
  import('@/components/CodeEditor').then((m) => ({ default: m.CodeEditor })),
);

export type BlockEditMode =
  | {
      kind: 'edit-block';
      startLine: number;
      endLine: number;
      content: string;
      language: string;
    }
  | {
      kind: 'insert-block';
      atLine: number;
      position: 'before' | 'after';
      language: string;
      content?: string;
      context?: 'table-row';
    }
  | { kind: 'edit-cell'; line: number; col: number; content: string };

interface BlockEditPopupProps {
  mode: BlockEditMode;
  reqPath: string;
  blockLabel: string;
  /** The file as the edit was opened on it. */
  source: SourceText;
  onClose: () => void;
  onSaved: () => void;
  onError: (msg: string) => void;
}

/** The mutation that saves `content` for an edit. */
function mutationOf(mode: BlockEditMode, content: string) {
  switch (mode.kind) {
    case 'edit-block':
      return {
        action: 'edit-block' as const,
        startLine: mode.startLine,
        endLine: mode.endLine,
        content: content + '\n',
      };
    case 'insert-block':
      return {
        action: 'insert-block' as const,
        atLine: mode.atLine,
        position: mode.position,
        content: content + '\n',
        ...(mode.context ? { context: mode.context } : {}),
      };
    case 'edit-cell':
      return {
        action: 'edit-cell' as const,
        line: mode.line,
        col: mode.col,
        content,
      };
  }
}

/** Capitalize the first letter of each word. */
function capitalize(s: string): string {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function BlockEditPopup({
  mode,
  reqPath,
  blockLabel,
  source,
  onClose,
  onSaved,
  onError,
}: BlockEditPopupProps) {
  const { pushUndo } = useUndo();

  /** Unified save handler for all edit modes. */
  const handleSave = useCallback(
    async (content: string) => {
      try {
        const reply = await server.fileMutate({
          '*': reqPath,
          ...mutationOf(mode, content),
          expected: expectedFor(mode, source.content),
        });
        pushUndo(reqPath, editStep(source, reply));
        onSaved();
      } catch (e: unknown) {
        onError(errorMessage(e));
      }
      return undefined;
    },
    [mode, reqPath, source, pushUndo, onSaved, onError],
  );

  const initialContent = mode.content ?? '';
  const language = mode.kind === 'edit-cell' ? 'md' : mode.language;
  const title =
    mode.kind === 'edit-block'
      ? `Edit ${capitalize(blockLabel)}`
      : mode.kind === 'edit-cell'
        ? 'Edit Cell'
        : `Insert ${capitalize(mode.position)} ${capitalize(blockLabel)}`;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div className="bg-popover border border-border rounded-lg shadow-lg w-full max-w-3xl max-h-[80vh] flex flex-col overflow-hidden">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-muted/50">
          <span className="text-sm font-medium text-foreground">{title}</span>
        </div>
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          <Suspense
            fallback={
              <Loading
                label="Loading editor…"
                className="py-8 justify-center"
              />
            }
          >
            <CodeEditor
              content={initialContent}
              fileName={`block.${language}`}
              onSave={handleSave}
              onCancel={onClose}
              saveShortcut="ctrl-enter"
              showToolbar
              autoFocus
              lineWrapping
              contained
            />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
