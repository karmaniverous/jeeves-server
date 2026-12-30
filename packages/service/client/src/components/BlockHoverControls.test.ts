import { expect, it, vi } from 'vitest';

import type { FileContent } from '@/lib/apiTypes';
import { UndoProvider } from '@/lib/UndoContext';
import { createElement, mountComponent, settle } from '@/test/reactHarness';

const server = vi.hoisted(() => ({ fileMutate: vi.fn() }));
vi.mock('@/lib/server', () => ({ server }));

/** The block under the pointer: line 1. */
const hoveredEl = document.createElement('p');
hoveredEl.setAttribute('data-source-start', '1');
hoveredEl.setAttribute('data-source-end', '1');
vi.mock('@/hooks/useBlockHover', () => ({
  useBlockHover: () => ({
    hoveredEl,
    hoverRect: { top: 0, left: 0, width: 1, height: 1 },
    controlsRef: { current: null },
    clearHover: vi.fn(),
  }),
}));

vi.mock('@/components/CodeEditor', () => ({
  CodeEditor: ({ onSave }: { onSave: (content: string) => void }) =>
    createElement('button', {
      title: 'Save',
      onClick: () => {
        onSave('edited');
      },
    }),
}));

const { BlockHoverControls } = await import('./BlockHoverControls');

const fileOf = (content: string): FileContent => ({
  type: 'markdown',
  fileName: 'a.md',
  breadcrumbs: [],
  isInsider: true,
  content,
  sha256: `version of <${content}>`,
});

it.each([
  ['edit', 'Edit', () => document.querySelector('button[title="Save"]')],
  [
    'delete',
    'Delete',
    () =>
      [...document.querySelectorAll('[role="alertdialog"] button')].find(
        (b) => b.textContent === 'Delete',
      ),
  ],
])(
  'an opened %s names the lines it was opened on, though the file was read again meanwhile',
  {
    meta: {
      harm: 'data-loss',
      catches:
        "Somebody else's new line moved the block while the popup or the question was open, and the edit or delete hits that line.",
    },
  },
  async (_name, title, confirmButton) => {
    server.fileMutate.mockReset().mockResolvedValue({ ok: true });
    const refs = { container: { current: null }, open: { current: false } };
    const Page = ({ fileRendered }: { fileRendered: FileContent }) =>
      createElement(
        UndoProvider,
        null,
        createElement(BlockHoverControls, {
          containerRef: refs.container,
          fileRendered,
          reqPath: 'j/a.md',
          refetch: () => Promise.resolve(),
          popupOpenRef: refs.open,
          onError: vi.fn(),
        }),
      );
    const page = await mountComponent(Page, { fileRendered: fileOf('mine\n') });
    document.body.append(page.container);
    const press = (button: Element | null | undefined) =>
      settle(() => {
        (button as HTMLElement).click();
      });
    await press(page.container.querySelector(`button[title="${title}"]`));
    await page.rerender({ fileRendered: fileOf('theirs\nmine\n') });
    await press(confirmButton());
    expect(server.fileMutate).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ startLine: 1, expected: 'mine' }),
    );
    await page.unmount();
    page.container.remove();
  },
);
