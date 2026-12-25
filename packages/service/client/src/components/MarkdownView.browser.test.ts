/**
 * A Markdown document's tables in real Chromium (#407): one wider than the reading card scrolls sideways inside it, one that fits looks as it did, an export page (`plain_code`) keeps the plain table, and the hover controls stay on the part of a cell that shows.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import type { FileContent } from '@/lib/apiTypes';
import { UndoProvider } from '@/lib/UndoContext';
import {
  createElement,
  MemoryRouter,
  mountComponent,
} from '@/test/reactHarness';
import { waitFor } from '@/test/waitFor';

import { MarkdownView } from './MarkdownView';

let unmount: () => Promise<void> = () => Promise.resolve();

afterEach(async () => {
  await unmount();
  window.history.replaceState(null, '', window.location.pathname);
});

/** A table of `columns` columns whose cells don't wrap. */
function table(columns: number): string {
  const row = (tag: string, text: string) =>
    `<tr>${Array.from({ length: columns }, (_, i) => `<${tag}>${text}_${String(i)}</${tag}>`).join('')}</tr>`;
  return `<table data-source-start="3" data-source-end="5"><thead>${row('th', 'a_long_heading')}</thead><tbody>${row('td', 'an_unbreakable_value')}</tbody></table>`;
}

/** Mount a document holding `body` at the medium width. */
async function mountDocument(body: string): Promise<void> {
  await page.viewport(1000, 700);
  const file = {
    type: 'markdown',
    fileName: 'x.md',
    content: '',
    isInsider: true,
    breadcrumbs: [],
    headings: [],
    html: body,
  } as FileContent;
  const mounted = await mountComponent(
    () =>
      createElement(
        MemoryRouter,
        null,
        createElement(
          UndoProvider,
          null,
          createElement(MarkdownView, {
            fileRendered: file,
            fileRaw: null,
            reqPath: 'j/x.md',
            proseWidth: 'medium',
            topBarHeight: 0,
            mainRef: { current: null },
            mobileTocOpen: false,
            setMobileTocOpen: () => undefined,
            refetch: () => Promise.resolve(),
          }),
        ),
      ),
    {},
  );
  document.body.append(mounted.container);
  unmount = async () => {
    await mounted.unmount();
    mounted.container.remove();
  };
}

const find = (selector: string) =>
  document.body.querySelector<HTMLElement>(selector)!;
const rect = (selector: string) => find(selector).getBoundingClientRect();

describe('a Markdown table', () => {
  it('scrolls inside the card when it is wider', async () => {
    await mountDocument(table(12));
    const scroller = find('.table-scroll');
    expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
    expect(rect('.table-scroll').right).toBeLessThan(rect('article').right);
    expect(document.documentElement.scrollWidth).toBe(
      document.documentElement.clientWidth,
    );
    scroller.scrollLeft = scroller.scrollWidth;
    expect(rect('td:last-child').right).toBeLessThanOrEqual(
      rect('.table-scroll').right + 1,
    );
  });

  it.each([
    ['between paragraphs', '<p>before</p>', '<p>after</p>'],
    ['after a heading', '<h2>before</h2>', '<p>after</p>'],
    ['alone', '', ''],
  ])(
    'that fits (%s) lies where the plain table of an export does',
    async (_name, before, after) => {
      const layout = async () => {
        await mountDocument(before + table(2) + after);
        const card = rect('article');
        const { top, left, width, height } = rect('article table');
        const found = {
          cardHeight: card.height,
          top: top - card.top,
          left: left - card.left,
          width,
          height,
        };
        const wrapped = document.querySelector('.table-scroll') !== null;
        await unmount();
        return { found, wrapped };
      };
      const shown = await layout();
      window.history.replaceState(null, '', '?plain_code=1');
      const exported = await layout();
      expect([shown.wrapped, exported.wrapped]).toEqual([true, false]);
      expect(shown.found).toEqual(exported.found);
    },
  );

  it('keeps its hover controls on the part of a cell that shows, as it scrolls', async () => {
    await mountDocument(table(12));
    const scroller = find('.table-scroll');
    const view = rect('.table-scroll');
    const cells = [...document.body.querySelectorAll<HTMLElement>('td')];
    const clipped = cells.find((c) => {
      const { left, right } = c.getBoundingClientRect();
      return left < view.right && right > view.right;
    })!;
    await userEvent.hover(clipped, { position: { x: 5, y: 10 } });
    const overlay = () =>
      document.body
        .querySelector('button[title="Copy"]')
        ?.parentElement?.parentElement?.getBoundingClientRect();
    await waitFor(() => {
      expect(overlay()?.right).toBeCloseTo(view.right + 6, 0);
    });
    scroller.scrollLeft += 60;
    await waitFor(() => {
      expect(overlay()?.left).toBeCloseTo(
        clipped.getBoundingClientRect().left - 6,
        0,
      );
    });
    scroller.scrollLeft = scroller.scrollWidth;
    await waitFor(() => {
      expect(overlay()).toBeUndefined();
    });
  });
});
