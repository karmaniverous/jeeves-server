/**
 * Hover-activated editing controls on rendered Markdown blocks.
 * Attaches to MarkdownView rendered content via event delegation.
 */
import { useCallback, useEffect, useState } from 'react';

import { BlockEditPopup } from '@/components/BlockEditPopup';
import {
  type BlockEdit,
  computeOverlayRect,
  copyTextOf,
  editFor,
  expectedFor,
  insertFor,
  type OverlayRect,
  type SourceRange,
  sourceRangeOf,
} from '@/components/blockHoverDom';
import { BlockHoverToolbar } from '@/components/BlockHoverToolbar';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useBlockHover } from '@/hooks/useBlockHover';
import { mayWriteFile } from '@/lib/accessLevel';
import type { FileContent } from '@/lib/apiTypes';
import { server } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';
import { editStep, type SourceText } from '@/lib/undoState';
import { useUndo } from '@/lib/useUndo';

interface BlockHoverControlsProps {
  containerRef: React.RefObject<HTMLElement | null>;
  fileRendered: FileContent;
  reqPath: string;
  refetch: () => Promise<void>;
  popupOpenRef: React.RefObject<boolean>;
  onError: (message: string) => void;
}

export function BlockHoverControls({
  containerRef,
  fileRendered,
  reqPath,
  refetch,
  popupOpenRef,
  onError,
}: BlockHoverControlsProps) {
  const { pushUndo } = useUndo();
  // Each with the file as it was opened on: read again meanwhile, its lines
  // may have moved.
  const [openedEdit, setOpenedEdit] = useState<
    (BlockEdit & { source: SourceText }) | null
  >(null);
  const [deleteTarget, setDeleteTarget] = useState<
    (SourceRange & { source: SourceText }) | null
  >(null);
  const [loadingRect, setLoadingRect] = useState<OverlayRect | null>(null);

  // Guards: skip if matchedRules is non-empty or the file may not be written
  const matchedRules = fileRendered.matchedRules;
  const skip =
    !mayWriteFile(fileRendered) || (matchedRules && matchedRules.length > 0);

  const { hoveredEl, hoverRect, controlsRef, clearHover } = useBlockHover(
    containerRef,
    fileRendered.html,
    !!skip,
  );

  // Source for COPY and EDIT: the text the article's lines are of. A newer
  // one has other lines, and a change made on it would meet the wrong ones.
  const { content: rawContent = '', sha256 } = fileRendered;

  // Sync popup-open ref so parent can suppress keyboard shortcuts without DOM queries
  const isPopupOpen = openedEdit !== null || deleteTarget !== null;
  useEffect(() => {
    popupOpenRef.current = isPopupOpen;
    return () => {
      popupOpenRef.current = false;
    };
  }, [isPopupOpen, popupOpenRef]);

  // --- Actions ---

  const handleCopy = useCallback(
    (el: Element) => {
      const text = copyTextOf(el, rawContent);
      // Browsers leave the clipboard out of pages served without HTTPS.
      const clipboard = navigator.clipboard as Clipboard | undefined;
      if (text !== null) clipboard?.writeText(text).catch(() => undefined);
    },
    [rawContent],
  );

  /** Open the popup on an edit, if there is one. */
  const openEdit = (edit: BlockEdit | null) => {
    if (edit)
      setOpenedEdit({ ...edit, source: { content: rawContent, sha256 } });
  };

  const handleDeleteConfirm = useCallback(async () => {
    if (!deleteTarget) return;
    const { startLine, endLine, source } = deleteTarget;
    setDeleteTarget(null);
    try {
      const reply = await server.fileMutate({
        '*': reqPath,
        action: 'delete-block',
        startLine,
        endLine,
        expected: expectedFor(
          { kind: 'edit-block', startLine, endLine },
          source.content,
        ),
      });
      pushUndo(reqPath, editStep(source, reply));
      clearHover();
      await refetch();
    } catch (e: unknown) {
      onError(errorMessage(e));
    }
  }, [deleteTarget, reqPath, pushUndo, refetch, clearHover, onError]);

  const handleSaved = useCallback(async () => {
    setOpenedEdit(null);
    // Compute loading rect from hoveredEl before clearing it
    const container = containerRef.current;
    if (hoveredEl && container) {
      setLoadingRect(computeOverlayRect(hoveredEl, container));
    }
    clearHover();
    try {
      await refetch();
    } finally {
      setLoadingRect(null);
    }
  }, [hoveredEl, refetch, containerRef, clearHover]);

  const handleSaveError = useCallback(
    (msg: string) => {
      setOpenedEdit(null);
      onError(msg);
    },
    [onError],
  );

  if (skip) return null;

  // No controls on a whole table head or body
  const tag = hoveredEl?.tagName.toLowerCase();
  const suppressControls = tag === 'thead' || tag === 'tbody';

  return (
    <>
      {/* Loading shimmer on block */}
      {loadingRect && (
        <div
          className="absolute pointer-events-none rounded bg-blue-500/10 animate-pulse"
          style={{
            top: loadingRect.top,
            left: loadingRect.left,
            width: loadingRect.width,
            height: loadingRect.height,
          }}
        />
      )}

      {/* Hover controls */}
      {hoveredEl && !suppressControls && hoverRect && (
        <BlockHoverToolbar
          hoveredEl={hoveredEl}
          hoverRect={hoverRect}
          controlsRef={controlsRef}
          onEdit={() => {
            openEdit(editFor(hoveredEl, rawContent));
          }}
          onCopy={() => {
            handleCopy(hoveredEl);
          }}
          onInsert={(position) => {
            openEdit(insertFor(hoveredEl, position));
          }}
          onDelete={() => {
            const range = sourceRangeOf(hoveredEl);
            if (range.startLine && range.endLine)
              setDeleteTarget({
                ...range,
                source: { content: rawContent, sha256 },
              });
          }}
        />
      )}

      {/* Delete confirmation */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete Block"
        description="Are you sure you want to delete this block? This cannot be undone."
        confirmLabel="Delete"
        onConfirm={() => {
          void handleDeleteConfirm();
        }}
      />

      {/* Edit popup */}
      {openedEdit && (
        <BlockEditPopup
          mode={openedEdit.mode}
          reqPath={reqPath}
          blockLabel={openedEdit.label}
          source={openedEdit.source}
          onClose={() => {
            setOpenedEdit(null);
          }}
          onSaved={() => {
            void handleSaved();
          }}
          onError={handleSaveError}
        />
      )}
    </>
  );
}
