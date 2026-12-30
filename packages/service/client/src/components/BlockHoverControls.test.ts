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

it(
  'an edit names the lines it was opened on, though the file was read again meanwhile',
  {
    meta: {
      harm: 'data-loss',
      catches:
        "Somebody else's new line moved the block while the popup was open, and the edit replaces that line.",
    },
  },
  async () => {
    server.fileMutate.mockResolvedValue({ ok: true });
    const refs = { container: { current: null }, open: { current: false } };
    const Page = ({ fileRaw }: { fileRaw: FileContent }) =>
      createElement(
        UndoProvider,
        null,
        createElement(BlockHoverControls, {
          containerRef: refs.container,
          fileRendered: fileOf('mine\n'),
          fileRaw,
          reqPath: 'j/a.md',
          refetch: () => Promise.resolve(),
          popupOpenRef: refs.open,
          onError: vi.fn(),
        }),
      );
    const page = await mountComponent(Page, { fileRaw: fileOf('mine\n') });
    const press = (title: string) =>
      settle(() => {
        page.container
          .querySelector<HTMLButtonElement>(`button[title="${title}"]`)
          ?.click();
      });
    await press('Edit');
    await page.rerender({ fileRaw: fileOf('theirs\nmine\n') });
    await press('Save');
    expect(server.fileMutate).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ startLine: 1, expected: 'mine' }),
    );
    await page.unmount();
  },
);
