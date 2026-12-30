import { createElement, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { FileContent } from '@/lib/apiTypes';
import { mountComponent, settle } from '@/test/reactHarness';

// The page was opened from a share link.
vi.mock('@/lib/server', () => ({
  pageCredential: { k: 'abc', exp: '9' },
  server: {},
}));

/** Stands in for the editor: counts how often one is made. */
const editors = vi.hoisted(() => {
  let load: () => void = () => undefined;
  const loaded = new Promise<void>((resolve) => {
    load = resolve;
  });
  return { made: 0, loaded, load };
});
vi.mock('./CodeEditor', async () => {
  await editors.loaded;
  return {
    CodeEditor: ({ version }: { version?: string }) => {
      useState(() => (editors.made += 1));
      return createElement('div', { 'data-editor': version });
    },
  };
});

const { FileContentView } = await import('./FileContentView');

/** What every file's answer has. */
const PAGE = { breadcrumbs: [], isInsider: true };

/** Props for a file of `type` at `j/a b.bin`. */
const propsFor = (type: FileContent['type']) => {
  const file: FileContent = { type, fileName: 'a b.bin', ...PAGE };
  return {
    reqPath: 'j/a b.bin',
    file,
    fileRaw: null,
    fileRendered: null,
    viewTab: 'raw' as 'raw' | 'rendered',
    editing: false,
    setEditing: vi.fn(),
    proseWidth: 'medium' as const,
    topBarHeight: 0,
    mainRef: { current: null },
    mobileTocOpen: false,
    setMobileTocOpen: vi.fn(),
    onSave: vi.fn(),
    edits: {
      onUndo: vi.fn(),
      onRedo: vi.fn(),
      onError: vi.fn(),
      refetch: vi.fn(),
    },
    loading: false,
  };
};

describe('FileContentView SVG files (Decision 62)', () => {
  it(
    'shows the sanitized html, never the raw content',
    {
      meta: {
        harm: 'access',
        catches:
          'A script in an SVG file runs on our page when the file is opened.',
      },
    },
    async () => {
      const svg: FileContent = {
        type: 'svg',
        fileName: 'a.svg',
        ...PAGE,
        content:
          '<svg xmlns="http://www.w3.org/2000/svg"><rect id="raw"/></svg>',
        html: '<svg xmlns="http://www.w3.org/2000/svg"><rect id="sanitized"/></svg>',
      };
      const view = await mountComponent(FileContentView, {
        ...propsFor('svg'),
        file: svg,
        fileRendered: svg,
        viewTab: 'rendered' as const,
      });
      expect(view.container.querySelector('#sanitized')).not.toBeNull();
      expect(view.container.querySelector('#raw')).toBeNull();
      await view.unmount();
    },
  );
});

describe('FileContentView editor', () => {
  it(
    'stays, hidden, while the other tab shows: its text and a save are not lost',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'What was typed is lost when the person looks at the other tab.',
      },
    },
    async () => {
      const file: FileContent = {
        type: 'svg',
        fileName: 'a.svg',
        ...PAGE,
        content: '<svg/>',
        html: '',
        sha256: 'opened',
      };
      const props = { ...propsFor('svg'), file, fileRaw: file, editing: true };
      const view = await mountComponent(FileContentView, props);
      // Its module loads on demand; the label is the raw tab's too.
      const label = () =>
        [...view.container.querySelectorAll('[hidden] *')].some((el) =>
          el.textContent.includes('Loading editor'),
        );
      expect(view.container.textContent).toContain('Loading editor');
      expect(label()).toBe(false);
      await view.rerender({ ...props, viewTab: 'rendered' });
      expect(label()).toBe(true);
      await view.rerender(props);
      editors.load();
      await vi.waitFor(async () => {
        await settle(() => undefined);
        expect(editor()).not.toBeNull();
      });
      function editor() {
        return view.container.querySelector<HTMLElement>('[data-editor]');
      }
      expect(editor()?.dataset.editor).toBe('opened');
      expect(editor()?.closest('[hidden]')).toBeNull();
      await view.rerender({ ...props, viewTab: 'rendered' });
      expect(editor()?.closest('[hidden]')).not.toBeNull();
      await view.rerender(props);
      expect(editor()?.closest('[hidden]')).toBeNull();
      expect(editors.made).toBe(1);
      await view.unmount();
    },
  );
});
