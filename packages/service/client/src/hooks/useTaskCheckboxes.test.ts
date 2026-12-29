import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderHook } from '@/test/reactHarness';
import { waitFor } from '@/test/waitFor';

const server = vi.hoisted(() => ({ fileMutate: vi.fn() }));
vi.mock('@/lib/server', () => ({ server }));

const { useTaskCheckboxes } = await import('./useTaskCheckboxes');

/** An article with two task checkboxes (disabled, as rendered). */
function article(): HTMLElement {
  const el = document.createElement('article');
  el.innerHTML =
    '<input type="checkbox" data-checkbox-index="0" disabled><input type="checkbox" data-checkbox-index="1" disabled><input type="checkbox">';
  return el;
}

interface Props {
  isInsider: boolean;
  html: string;
}

describe('useTaskCheckboxes', () => {
  let el: HTMLElement;
  const useProbe = ({ isInsider, html }: Props) => {
    useTaskCheckboxes({ current: el }, html, isInsider, 'j/a.md');
  };

  beforeEach(() => {
    vi.clearAllMocks();
    server.fileMutate.mockResolvedValue({ ok: true });
    el = article();
  });

  const boxes = () =>
    Array.from(el.querySelectorAll<HTMLInputElement>('input'));

  it(
    'warns when a toggle fails',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A ticked box that could not be saved stays ticked on the page.',
      },
    },
    async () => {
      const warn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => undefined);
      server.fileMutate.mockRejectedValue(new Error('down'));
      const hook = await renderHook(useProbe, { isInsider: true, html: 'a' });
      boxes()[0].dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => {
        expect(warn).toHaveBeenCalledWith(
          'Checkbox toggle failed for index',
          0,
        );
      });
      warn.mockRestore();
      await hook.unmount();
    },
  );
});
