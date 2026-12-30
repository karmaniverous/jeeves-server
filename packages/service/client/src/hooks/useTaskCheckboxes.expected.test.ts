import { expect, it, vi } from 'vitest';

import type { FileContent } from '@/lib/apiTypes';
import { NO_EDITS } from '@/lib/documentEdits';
import { createElement, mountComponent, settle } from '@/test/reactHarness';

const server = vi.hoisted(() => ({ fileMutate: vi.fn() }));
vi.mock('@/lib/server', () => ({ server }));

const { useTaskCheckboxes } = await import('./useTaskCheckboxes');

const FILE: FileContent = {
  type: 'markdown',
  fileName: 'a.md',
  breadcrumbs: [],
  isInsider: true,
  // The second task has its box on the line after its bullet.
  content: '- [ ] one\n-\n  [x] two\n',
  html: `<ul>
    <li data-source-start="1" data-source-end="1"><input type="checkbox" data-checkbox-index="0"> one</li>
    <li data-source-start="2" data-source-end="3"><input type="checkbox" data-checkbox-index="1" checked> two</li>
  </ul>`,
};

const holder: { current: HTMLElement | null } = { current: null };
function Article() {
  useTaskCheckboxes(holder, FILE, 'j/a.md', NO_EDITS.ticks, vi.fn());
  return createElement('article', {
    ref: holder,
    dangerouslySetInnerHTML: { __html: FILE.html! },
  });
}

it(
  'a click names the task that the page shows',
  {
    meta: {
      harm: 'data-loss',
      catches:
        'Somebody added a task above, and the click changes that one: the server was not told which task the person saw.',
    },
  },
  async () => {
    server.fileMutate.mockReset().mockResolvedValue({ ok: true });
    const page = await mountComponent(Article, {});
    document.body.append(page.container);
    await settle(() => {
      page.container.querySelectorAll('input')[1].click();
    });
    expect(server.fileMutate).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ index: 1, expected: '  [x] two' }),
    );
    await page.unmount();
    page.container.remove();
  },
);
