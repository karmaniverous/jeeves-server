/**
 * Sorting and filtering the folder listing in real Chromium (Decision 40; T10b harness): a header click and the filters put the view in the URL and restart from the top, a batch still loading for the old view is dropped, a failed restart leaves no rows of the old view (and Retry loads the new one), the URL stays put while the filter is unchanged, and a type filter the folder no longer holds stays selectable. The server is a fake folder of 250 files (`test/listingHarness.ts`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { userEvent } from 'vitest/browser';

import { fakeBrowse, type FakeBrowseInput, seen } from '@/test/listingHarness';
import { type ListingPage, mountListing } from '@/test/listingPage';
import { settle } from '@/test/reactHarness';

const server = vi.hoisted(() => ({ browse: vi.fn() }));
vi.mock('@/lib/server', () => ({ server, client: server }));

let page: ListingPage;

beforeEach(async () => {
  server.browse.mockImplementation(fakeBrowse);
  sessionStorage.clear();
  page = await mountListing();
  await vi.waitFor(() => {
    expect(page.rows()).toHaveLength(100);
  });
});

afterEach(() => {
  page.unmount();
  vi.clearAllMocks();
});

const sortByName = () =>
  page.click(page.header('Name').querySelector('button'));
/** The type filter's dropdown button (it says the chosen type, or All). */
const typeButton = () =>
  page.scroller.querySelector('button[aria-label^="Type: "]') as HTMLElement;
/** The types the opened dropdown offers. */
const typeOptions = () => [
  ...(typeButton().parentElement?.querySelectorAll<HTMLElement>(
    '.overflow-y-auto button',
  ) ?? []),
];

describe('sorting and filtering the folder listing', () => {
  it('sorts from a header click, in the URL, from the top', async () => {
    await page.scrollTo(1500);
    await sortByName();
    await vi.waitFor(() => {
      expect(page.firstRow()).toContain('f249.md');
    });
    expect(seen.search).toBe('?sort=name&order=desc');
    expect(page.header('Name').getAttribute('aria-sort')).toBe('descending');
    expect(page.scroller.scrollTop).toBe(0);
  });

  it('drops a batch still loading when the sort changes', async () => {
    let release = () => undefined as unknown;
    server.browse.mockImplementation((input: FakeBrowseInput) =>
      input.cursor
        ? new Promise((resolve) => {
            release = () => {
              resolve(fakeBrowse(input));
            };
          })
        : fakeBrowse(input),
    );
    await page.click(page.button('Load more'));
    await sortByName();
    await vi.waitFor(() => {
      expect(page.firstRow()).toContain('f249.md');
    });
    await settle(release, 50);
    expect(page.rows()).toHaveLength(100);
    expect(page.scroller.textContent).not.toContain('f100.md');
  });

  it('ignores a batch of the old view that fails after the sort changed', async () => {
    let fail = () => undefined as unknown;
    server.browse.mockImplementation((input: FakeBrowseInput) =>
      input.cursor
        ? new Promise((_resolve, reject) => {
            fail = () => {
              reject(new Error('offline'));
            };
          })
        : fakeBrowse(input),
    );
    await page.click(page.button('Load more'));
    await sortByName();
    await vi.waitFor(() => {
      expect(page.firstRow()).toContain('f249.md');
    });
    await settle(fail, 50);
    expect(page.scroller.textContent).not.toContain('Error:');
    expect(page.rows()).toHaveLength(100);
  });

  it('a failed restart shows no old rows and no old cursor; Retry loads the new view', async () => {
    server.browse.mockRejectedValueOnce(new Error('offline'));
    await sortByName();
    await vi.waitFor(() => {
      expect(page.scroller.textContent).toContain('Error: offline');
    });
    expect(page.rows()).toHaveLength(0);
    expect(page.button('Load more')).toBeUndefined();
    expect(page.scroller.querySelector('[role="status"]')?.textContent).toBe(
      'The list could not be loaded',
    );
    expect(page.scroller.querySelector('[role="alert"]')?.textContent).toBe(
      'Error: offline',
    );
    await page.click(page.button('Retry'));
    await vi.waitFor(() => {
      expect(page.firstRow()).toContain('f249.md');
    });
    expect(server.browse).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ cursor: expect.anything() as unknown }),
    );
  });

  it('leaves the URL alone while the filter is unchanged', async () => {
    const key = seen.key;
    await settle(undefined, 700);
    expect(seen.key).toBe(key);
  });

  it('applies the type filter at once, in the URL', async () => {
    expect(typeButton().textContent).toBe('All');
    await page.click(typeButton());
    expect(typeOptions().map((o) => o.textContent)).toEqual([
      'Folders',
      'Files',
      'MD',
    ]);
    await page.click(typeOptions()[0]);
    expect(seen.search).toBe('?type=folders');
    expect(server.browse).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'folders', limit: 100 }),
    );
  });

  it('clears the type filter when the chosen type is chosen again', async () => {
    await page.click(typeButton());
    await page.click(typeOptions()[1]);
    expect(seen.search).toBe('?type=files');
    expect(typeButton().getAttribute('aria-label')).toBe('Type: Files');
    await page.click(typeButton());
    await page.click(typeOptions()[1]);
    expect(seen.search).toBe('');
    expect(typeButton().getAttribute('aria-label')).toBe('Type: All');
  });

  it('says whether the type list is open, and closes it on Escape', async () => {
    expect(typeButton().getAttribute('aria-expanded')).toBe('false');
    await page.click(typeButton());
    expect(typeButton().getAttribute('aria-expanded')).toBe('true');
    await userEvent.keyboard('{Escape}');
    await vi.waitFor(() => {
      expect(typeButton().getAttribute('aria-expanded')).toBe('false');
    });
    expect(typeOptions()).toEqual([]);
  });

  it('keeps a type filter the folder no longer holds selectable', async () => {
    await page.go('/browse/r?type=.pdf');
    await vi.waitFor(() => {
      expect(typeButton().textContent).toBe('PDF');
    });
    await page.click(typeButton());
    expect(typeOptions().map((o) => o.textContent)).toEqual([
      'Folders',
      'Files',
      'MD',
      'PDF',
    ]);
  });

  it('applies the name filter once typing pauses', async () => {
    const input = page.scroller.querySelector(
      'input[aria-label="Filter by name"]',
    ) as HTMLInputElement;
    await settle(() => {
      const setValue = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set;
      setValue?.call(input, 'f01');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(seen.search).toBe('');
    await vi.waitFor(() => {
      expect(page.rows()).toHaveLength(10);
    });
    expect(seen.search).toBe('?name=f01');
    expect(page.scroller.textContent).toContain('10 items');
  });
});
