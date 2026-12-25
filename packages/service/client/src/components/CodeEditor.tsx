/**
 * Lazy-loaded CodeMirror editor for in-browser text editing.
 * Only imported when the user clicks Edit on a text file's Raw tab.
 */
import type { EditorView } from '@codemirror/view';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useLatestRef } from '@/hooks/useLatestRef';
import { getLanguageExtension, loadCodeMirror } from '@/lib/codemirror';
import type { SavedFile } from '@/lib/saveFile';
import { errorMessage } from '@/lib/serverErrors';
import { useTheme } from '@/lib/theme';

interface CodeEditorProps {
  content: string;
  fileName: string;
  onSave: (
    content: string,
    version: string | undefined,
  ) => Promise<SavedFile | undefined>;
  /** Called when all of the text is saved, with nothing to warn of. */
  onSaved?: () => void;
  /** `sha256` of `content`, for `onSave`. */
  version?: string;
  onCancel?: () => void;
  /** Keyboard shortcut for save. Default: 'ctrl-s'. */
  saveShortcut?: 'ctrl-s' | 'ctrl-enter';
  /** Whether to show the toolbar. Default: true. */
  showToolbar?: boolean;
  /** Whether to focus the editor on mount. Default: false. */
  autoFocus?: boolean;
  /** Whether to enable soft line wrapping. Default: false. */
  lineWrapping?: boolean;
  /** Whether to constrain the editor to its container via absolute positioning. Default: false. */
  contained?: boolean;
}

export function CodeEditor({
  content,
  fileName,
  onSave,
  onSaved,
  version,
  onCancel,
  saveShortcut = 'ctrl-s',
  showToolbar = true,
  autoFocus = false,
  lineWrapping = false,
  contained = false,
}: CodeEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  /** What to know of the last save: it failed, or came with a warning. */
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [theme] = useTheme();
  const savedContentRef = useRef(content);
  // Taken with the text the editor opens, then what each save wrote.
  const versionRef = useRef(version);
  /** While a save runs: whether another was asked for. */
  const runningRef = useRef<{ again: boolean } | null>(null);

  const handleSave = useCallback(async () => {
    const view = viewRef.current;
    if (!view) return;
    if (runningRef.current) {
      runningRef.current.again = true;
      return;
    }
    const running = { again: false };
    runningRef.current = running;
    const askedAgain = () => running.again;
    const isChanged = () =>
      view.state.doc.toString() !== savedContentRef.current;
    setSaving(true);
    setSaveNote(null);
    try {
      let saved: SavedFile | undefined;
      do {
        running.again = false;
        const text = view.state.doc.toString();
        saved = await onSave(text, versionRef.current);
        versionRef.current = saved?.version;
        savedContentRef.current = text;
      } while (askedAgain() && isChanged());
      setDirty(isChanged());
      setSaveNote(saved?.warning ?? null);
      // Text typed meanwhile, or a warning, keeps the editor open.
      if (!isChanged() && !saved?.warning && viewRef.current === view)
        onSaved?.();
    } catch (e: unknown) {
      setSaveNote(`Not saved: ${errorMessage(e)}`);
    } finally {
      runningRef.current = null;
      setSaving(false);
    }
  }, [onSave, onSaved]);

  // The editor is built once, from the props it mounted with; its key
  // bindings call the latest save and cancel handlers through refs.
  const [initial] = useState(() => ({
    content,
    fileName,
    saveShortcut,
    hasCancel: onCancel !== undefined,
    autoFocus,
    lineWrapping,
    theme,
  }));
  const handleSaveRef = useLatestRef(handleSave);
  const onCancelRef = useLatestRef(onCancel);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let destroyed = false;
    const isDestroyed = () => destroyed;

    void (async () => {
      const { EditorView, EditorState, Prec, basicSetup, keymap, oneDark } =
        await loadCodeMirror();
      if (isDestroyed()) return;

      const ext = initial.fileName.split('.').pop() ?? '';
      const langExt = await getLanguageExtension(ext);
      if (isDestroyed()) return;

      const keybindings: { key: string; run: () => boolean }[] = [
        {
          key: initial.saveShortcut === 'ctrl-enter' ? 'Mod-Enter' : 'Mod-s',
          run: () => {
            void handleSaveRef.current();
            return true;
          },
        },
      ];
      if (initial.hasCancel) {
        keybindings.push({
          key: 'Escape',
          run: () => {
            onCancelRef.current?.();
            return true;
          },
        });
      }

      const extensions = [
        basicSetup,
        Prec.highest(keymap.of(keybindings)),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            const current = update.state.doc.toString();
            setDirty(current !== savedContentRef.current);
          }
        }),
        EditorView.theme({
          '&': { fontSize: '14px', flex: '1 1 0%', minHeight: '0' },
          '.cm-scroller': { overflow: 'auto' },
          '.cm-content': {
            fontFamily: "'JetBrains Mono', 'Fira Code', 'Consolas', monospace",
          },
          '.cm-gutters': {
            fontFamily: "'JetBrains Mono', 'Fira Code', 'Consolas', monospace",
          },
        }),
      ];

      if (initial.lineWrapping) {
        extensions.push(EditorView.lineWrapping);
      }

      if (initial.theme === 'dark') {
        extensions.push(oneDark);
      }

      if (langExt) {
        extensions.push(langExt);
      }

      const state = EditorState.create({
        doc: initial.content,
        extensions,
      });

      const view = new EditorView({ state, parent: container });

      viewRef.current = view;
      if (initial.autoFocus) view.focus();
      setLoading(false);
    })();

    return () => {
      destroyed = true;
      if (viewRef.current) {
        viewRef.current.destroy();
        viewRef.current = null;
      }
    };
  }, [initial, handleSaveRef, onCancelRef]);

  return (
    <div
      className={`flex flex-col overflow-hidden ${contained ? 'flex-1 min-h-0' : 'h-full'}`}
    >
      {/* Toolbar */}
      {showToolbar && (
        <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-muted/50">
          <span className="text-sm font-medium text-foreground">Editing</span>
          {dirty && (
            <span className="text-xs px-1.5 py-0.5 bg-amber-500/20 text-amber-600 dark:text-amber-400 rounded">
              unsaved
            </span>
          )}
          <div className="flex-1" />
          {onCancel && (
            <button
              onClick={onCancel}
              className="px-3 py-1 text-sm rounded border border-border text-muted-foreground hover:bg-accent transition-colors"
            >
              Cancel
            </button>
          )}
          <button
            onClick={() => {
              void handleSave();
            }}
            disabled={saving || !dirty}
            className="px-3 py-1 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
          <span className="text-xs text-muted-foreground hidden sm:inline">
            {saveShortcut === 'ctrl-enter' ? 'Ctrl+Enter' : 'Ctrl+S'}
          </span>
        </div>
      )}

      {saveNote && (
        <p
          role="alert"
          className="px-3 py-2 text-sm border-b border-border bg-red-500/10 text-red-600 dark:text-red-400"
        >
          {saveNote}
        </p>
      )}

      {/* Editor */}
      <div
        ref={containerRef}
        className="flex-1 min-h-0 overflow-hidden flex flex-col"
      >
        {loading && (
          <div className="flex items-center justify-center h-32 text-muted-foreground">
            Loading editor…
          </div>
        )}
      </div>
    </div>
  );
}
