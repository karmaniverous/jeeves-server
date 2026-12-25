import { describe, expect, it, vi } from 'vitest';

import type { SavedFile } from '@/lib/saveFile';
import { mountComponent, settle } from '@/test/reactHarness';

interface Binding {
  key: string;
  run: () => boolean;
}

// A stand-in for the CodeMirror modules: records views and key bindings.
const cm = vi.hoisted(() => {
  const views: {
    doc: string;
    focused: boolean;
    destroyed: boolean;
    /** Replace the text, as typing does. */
    type: (text: string) => void;
  }[] = [];
  const keymaps: Binding[][] = [];
  class EditorView {
    static theme = () => ({});
    static updateListener = { of: () => ({}) };
    static lineWrapping = {};
    record: (typeof views)[number];
    state: { doc: { toString: () => string } };
    constructor({ state }: { state: { doc: { toString: () => string } } }) {
      this.state = state;
      this.record = {
        doc: state.doc.toString(),
        focused: false,
        destroyed: false,
        type: (text) => {
          this.state = { doc: { toString: () => text } };
        },
      };
      views.push(this.record);
    }
    focus() {
      this.record.focused = true;
    }
    destroy() {
      this.record.destroyed = true;
    }
  }
  const module = {
    EditorView,
    EditorState: {
      create: ({ doc }: { doc: string }) => ({ doc: { toString: () => doc } }),
    },
    Prec: { highest: (x: unknown) => x },
    basicSetup: {},
    keymap: {
      of: (bindings: Binding[]) => {
        keymaps.push(bindings);
        return {};
      },
    },
    oneDark: {},
  };
  return { views, keymaps, module };
});

vi.mock('@/lib/codemirror', () => ({
  loadCodeMirror: () => Promise.resolve(cm.module),
  getLanguageExtension: () => Promise.resolve(null),
}));
vi.mock('@/lib/theme', () => ({ useTheme: () => ['light'] }));

const { CodeEditor } = await import('./CodeEditor');

const binding = (key: string) => cm.keymaps.at(-1)?.find((b) => b.key === key);

describe('CodeEditor', () => {
  it('builds the editor once and keys call the latest handlers', async () => {
    const firstSave = vi.fn(() => Promise.resolve(undefined));
    const firstCancel = vi.fn();
    const mounted = await mountComponent(CodeEditor, {
      content: 'initial',
      fileName: 'a.md',
      onSave: firstSave,
      onCancel: firstCancel,
      autoFocus: true,
    });
    expect(cm.views).toHaveLength(1);
    expect(cm.views[0]).toMatchObject({ doc: 'initial', focused: true });

    const latestSave = vi.fn(() => Promise.resolve(undefined));
    const latestCancel = vi.fn();
    await mounted.rerender({
      content: 'changed',
      fileName: 'b.md',
      onSave: latestSave,
      onCancel: latestCancel,
      autoFocus: true,
    });
    // New props don't rebuild the editor or replace its document.
    expect(cm.views).toHaveLength(1);

    await settle(() => binding('Mod-s')?.run());
    expect(latestSave).toHaveBeenCalledExactlyOnceWith('initial', undefined);
    expect(firstSave).not.toHaveBeenCalled();

    binding('Escape')?.run();
    expect(latestCancel).toHaveBeenCalledOnce();
    expect(firstCancel).not.toHaveBeenCalled();

    await mounted.unmount();
    expect(cm.views[0].destroyed).toBe(true);
  });

  /** An editor whose saves end when the test says so. */
  async function mountSaving() {
    const ends: {
      resolve: (saved: SavedFile) => void;
      reject: (e: Error) => void;
    }[] = [];
    const onSave = vi.fn(
      () =>
        new Promise<SavedFile>((resolve, reject) => {
          ends.push({ resolve, reject });
        }),
    );
    const onSaved = vi.fn();
    const props = { content: 'A', fileName: 'a.json', onSave, onSaved };
    const mounted = await mountComponent(CodeEditor, {
      ...props,
      version: 'v',
    });
    const type = cm.views.at(-1)!.type;
    const press = () => settle(() => binding('Mod-s')?.run());
    const alert = () =>
      mounted.container.querySelector('[role="alert"]')?.textContent;
    return { ...mounted, props, ends, onSave, onSaved, type, press, alert };
  }

  it('saves over the version its text came with, then over its own', async () => {
    const editor = await mountSaving();
    // The page has read somebody else's text meanwhile.
    await editor.rerender({ ...editor.props, content: 'C', version: 'theirs' });
    editor.type('B');
    await editor.press();
    expect(editor.onSave).toHaveBeenLastCalledWith('B', 'v');
    await settle(() => {
      editor.ends[0].resolve({ version: 'w', warning: 'not in effect' });
    });
    expect(editor.alert()).toBe('not in effect');
    expect(editor.onSaved).not.toHaveBeenCalled();
    editor.type('C');
    await editor.press();
    expect(editor.alert()).toBeUndefined();
    expect(editor.onSave).toHaveBeenLastCalledWith('C', 'w');
    await settle(() => {
      editor.ends[1].resolve({ version: 'x' });
    });
    expect(editor.onSaved).toHaveBeenCalledOnce();
    await editor.unmount();
  });

  it('a save asked for during another follows it, and its failure shows', async () => {
    const editor = await mountSaving();
    editor.type('B');
    await editor.press();
    editor.type('B and more');
    await editor.press();
    expect(editor.onSave).toHaveBeenCalledOnce();
    await settle(() => {
      editor.ends[0].resolve({ version: 'w' });
    });
    expect(editor.onSave).toHaveBeenLastCalledWith('B and more', 'w');
    await settle(() => {
      editor.ends[1].reject(new Error('down'));
    });
    expect(editor.alert()).toBe('Not saved: down');
    expect(editor.onSaved).not.toHaveBeenCalled();
    await editor.unmount();
  });

  it('says "unsaved" when a queued save back to the first text fails', async () => {
    const editor = await mountSaving();
    editor.type('B');
    await editor.press();
    editor.type('A');
    await editor.press();
    await settle(() => {
      editor.ends[0].resolve({ version: 'w' });
    });
    await settle(() => {
      editor.ends[1].reject(new Error('down'));
    });
    expect(editor.container.textContent).toContain('unsaved');
    await editor.unmount();
  });

  it('a second press with nothing typed since saves once', async () => {
    const editor = await mountSaving();
    editor.type('B');
    await editor.press();
    await editor.press();
    await settle(() => {
      editor.ends[0].resolve({ version: 'w' });
    });
    expect(editor.onSave).toHaveBeenCalledOnce();
    expect(editor.onSaved).toHaveBeenCalledOnce();
    await editor.unmount();
  });

  it('stays open for text typed during a save', async () => {
    const editor = await mountSaving();
    editor.type('B');
    await editor.press();
    editor.type('B and more');
    await settle(() => {
      editor.ends[0].resolve({ version: 'w' });
    });
    expect(editor.onSave).toHaveBeenCalledOnce();
    expect(editor.onSaved).not.toHaveBeenCalled();
    expect(editor.container.textContent).toContain('unsaved');
    await editor.unmount();
  });

  it('closes nothing once it is gone itself', async () => {
    const editor = await mountSaving();
    editor.type('B');
    await editor.press();
    await editor.unmount();
    await settle(() => {
      editor.ends[0].resolve({ version: 'w' });
    });
    expect(editor.onSaved).not.toHaveBeenCalled();
  });

  it('binds Ctrl+Enter and no Escape when mounted without a cancel handler', async () => {
    const mounted = await mountComponent(CodeEditor, {
      content: 'x',
      fileName: 'note.txt',
      onSave: () => Promise.resolve(undefined),
      saveShortcut: 'ctrl-enter',
    });
    expect(binding('Mod-Enter')).toBeDefined();
    expect(binding('Mod-s')).toBeUndefined();
    expect(binding('Escape')).toBeUndefined();
    expect(cm.views.at(-1)?.focused).toBe(false);
    await mounted.unmount();
  });
});
