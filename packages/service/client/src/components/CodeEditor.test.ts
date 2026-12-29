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

  it(
    'saves over the version its text came with, then over its own',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A second save overwrites what somebody else changed after the first.',
      },
    },
    async () => {
      const editor = await mountSaving();
      // The page has read somebody else's text meanwhile.
      await editor.rerender({
        ...editor.props,
        content: 'C',
        version: 'theirs',
      });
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
    },
  );

  it(
    'a save asked for during another follows it, and its failure shows',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A save that was asked for during another never happens, or fails without a word.',
      },
    },
    async () => {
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
    },
  );

  it(
    'stays open for text typed during a save',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'What was typed while a save was running is lost when the editor closes.',
      },
    },
    async () => {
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
    },
  );
});
