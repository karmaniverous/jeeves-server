import { createElement } from 'react';
import { expect, it, vi } from 'vitest';

import type { FileContent } from '@/lib/apiTypes';
import { NO_EDITS } from '@/lib/documentEdits';
import { UndoProvider } from '@/lib/UndoContext';
import { mountComponent, settle } from '@/test/reactHarness';

vi.mock('@/lib/server', () => ({ server: {} }));

const { MarkdownView } = await import('./MarkdownView');

const FILE: FileContent = {
  type: 'markdown',
  fileName: 'a.md',
  breadcrumbs: [],
  isInsider: true,
  content: 'text\n',
  html: '<p>text</p>',
};

it(
  'redoes on Ctrl+Shift+Z, though the browser sends a capital letter',
  {
    meta: {
      harm: 'silent-failure',
      catches:
        'The shortcut does nothing in most browsers, and nothing says so.',
    },
  },
  async () => {
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    const refs = { main: { current: null } };
    const Page = () =>
      createElement(
        UndoProvider,
        null,
        createElement(MarkdownView, {
          fileRendered: FILE,
          reqPath: 'j/a.md',
          mainRef: refs.main,
          proseWidth: 'medium',
          topBarHeight: 0,
          mobileTocOpen: false,
          setMobileTocOpen: vi.fn(),
          edits: { ...NO_EDITS, onUndo, onRedo },
        }),
      );
    const page = await mountComponent(Page, {});
    await settle(() => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Z',
          ctrlKey: true,
          shiftKey: true,
        }),
      );
    });
    expect(onRedo).toHaveBeenCalledOnce();
    expect(onUndo).not.toHaveBeenCalled();
    await page.unmount();
  },
);
