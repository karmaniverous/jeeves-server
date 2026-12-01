/**
 * The folder listing view in real Chromium (Decision 40; T10b harness): the header stays pinned while the list scrolls, the next batch loads as the user nears the bottom and from Load more, a header click and the name filter put the sort and filter in the URL and restart from the top, and Back loads to the remembered depth and restores the scroll position. The server is a fake folder of 250 files.
 */
import '@/index.css';

import { act, createElement, useEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  MemoryRouter,
  type NavigateFunction,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useLatestRef } from '@/hooks/useLatestRef';
import type { DirectoryListing } from '@/lib/apiTypes';
import { LISTING_BATCH, listingParamsOf } from '@/lib/listingParams';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** The fake folder: f000.md … f249.md. */
const NAMES = Array.from(
  { length: 250 },
  (_, i) => `f${String(i).padStart(3, '0')}.md`,
);

/** The fake `browse`: name filter, name order, numeric cursors. */
function fakeBrowse(input: {
  '*': string;
  order?: string;
  name?: string;
  limit?: number;
  cursor?: string;
}): Promise<DirectoryListing> {
  let rows = NAMES.filter((n) => n.includes(input.name ?? ''));
  if (input.order === 'desc') rows = [...rows].reverse();
  const start = input.cursor ? Number(input.cursor) : 0;
  const end = start + (input.limit ?? rows.length);
  return Promise.resolve({
    path: input['*'],
    entries: rows.slice(start, end).map((name) => ({
      name,
      type: 'file' as const,
      ext: '.md',
      size: 1,
      mtime: '2026-01-01',
      itemCount: null,
    })),
    breadcrumbs: [],
    isInsider: false,
    ...(end < rows.length ? { nextCursor: String(end) } : {}),
    total: rows.length,
    extensions: ['.md'],
  });
}

const server = vi.hoisted(() => ({ browse: vi.fn() }));
vi.mock('@/lib/server', () => ({ server, client: server }));

const { DirectoryListingView } = await import('./DirectoryListingView');

/** What the probe saw last. */
const seen: { navigate?: NavigateFunction; search: string; key: string } = {
  search: '',
  key: '',
};

/** Records the router's navigate function and the page query. */
function Probe() {
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => {
    Object.assign(seen, {
      navigate,
      search: location.search,
      key: location.key,
    });
  }, [location, navigate]);
  return null;
}

/**
 * Loads a folder's first batch when the path changes, with the query the
 * URL has then, as `useFileData` does; then shows the view.
 */
function Folder({ scroller }: { scroller: HTMLElement }) {
  const path = useParams()['*'] ?? '';
  const [search] = useSearchParams();
  const searchRef = useLatestRef(search);
  const [initial, setInitial] = useState<DirectoryListing | null>(null);
  useEffect(() => {
    void fakeBrowse({
      '*': path,
      ...listingParamsOf(searchRef.current),
      limit: LISTING_BATCH,
    }).then(setInitial);
  }, [path, searchRef]);
  if (initial?.path !== path) return null;
  return createElement(DirectoryListingView, {
    key: path,
    reqPath: path,
    initial,
    isInsider: false,
    shareSettings: { expiry: '', depth: 0, dirs: false },
    onShareSettingsChange: () => undefined,
    scrollRef: { current: scroller },
  });
}

let scroller: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  server.browse.mockImplementation(fakeBrowse);
  sessionStorage.clear();
  scroller = document.createElement('div');
  scroller.style.height = '300px';
  scroller.style.overflowY = 'auto';
  document.body.append(scroller);
  const mount = document.createElement('div');
  scroller.append(mount);
  root = createRoot(mount);
  await act(async () => {
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/browse/r'] },
        createElement(Probe),
        createElement(
          Routes,
          null,
          createElement(Route, {
            path: '/browse/*',
            element: createElement(Folder, { key: 'folder', scroller }),
          }),
        ),
      ),
    );
    await Promise.resolve();
  });
  await vi.waitFor(() => {
    expect(rows()).toHaveLength(100);
  });
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  scroller.remove();
  vi.clearAllMocks();
});

const rows = () => [...scroller.querySelectorAll('tbody tr')];
const firstRow = () => rows()[0]?.textContent ?? '';
const header = (label: string) =>
  [...scroller.querySelectorAll('th')].find((th) =>
    th.textContent.includes(label),
  ) as HTMLTableCellElement;
const scrollTo = (top: number) =>
  act(async () => {
    scroller.scrollTop = top;
    scroller.dispatchEvent(new Event('scroll'));
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });

describe('the folder listing in a browser', () => {
  it('keeps the header pinned while the rows scroll', async () => {
    await scrollTo(1500);
    expect(scroller.scrollTop).toBe(1500);
    const top = header('Name').getBoundingClientRect().top;
    expect(Math.abs(top - scroller.getBoundingClientRect().top)).toBeLessThan(
      1,
    );
  });

  it('loads the next batch as the user nears the bottom', async () => {
    await scrollTo(scroller.scrollHeight);
    await vi.waitFor(() => {
      expect(rows()).toHaveLength(200);
    });
    expect(server.browse).toHaveBeenCalledWith(
      expect.objectContaining({ cursor: '100', limit: 100 }),
    );
    expect(scroller.textContent).toContain('Showing 200 of 250 items');
  });

  it('loads the next batch from Load more', async () => {
    const button = [...scroller.querySelectorAll('button')].find(
      (b) => b.textContent === 'Load more',
    );
    await act(async () => {
      button?.click();
      await Promise.resolve();
    });
    await vi.waitFor(() => {
      expect(rows()).toHaveLength(200);
    });
  });

  it('sorts from a header click, in the URL, from the top', async () => {
    await scrollTo(1500);
    await act(async () => {
      header('Name').querySelector('button')?.click();
      await Promise.resolve();
    });
    await vi.waitFor(() => {
      expect(firstRow()).toContain('f249.md');
    });
    expect(seen.search).toBe('?sort=name&order=desc');
    expect(header('Name').getAttribute('aria-sort')).toBe('descending');
    expect(scroller.scrollTop).toBe(0);
  });

  it('drops a batch still loading when the sort changes', async () => {
    let release = () => undefined as unknown;
    server.browse.mockImplementation(
      (input: Parameters<typeof fakeBrowse>[0]) =>
        input.cursor
          ? new Promise((resolve) => {
              release = () => {
                resolve(fakeBrowse(input));
              };
            })
          : fakeBrowse(input),
    );
    const loadMore = [...scroller.querySelectorAll('button')].find(
      (b) => b.textContent === 'Load more',
    );
    await act(async () => {
      loadMore?.click();
      await Promise.resolve();
    });
    await act(async () => {
      header('Name').querySelector('button')?.click();
      await Promise.resolve();
    });
    await vi.waitFor(() => {
      expect(firstRow()).toContain('f249.md');
    });
    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(rows()).toHaveLength(100);
    expect(scroller.textContent).not.toContain('f100.md');
  });

  it('leaves the URL alone while the filter is unchanged', async () => {
    const key = seen.key;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 700));
    });
    expect(seen.key).toBe(key);
  });

  it('applies the name filter once typing pauses', async () => {
    const input = scroller.querySelector(
      'input[aria-label="Filter by name"]',
    ) as HTMLInputElement;
    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set;
      setValue?.call(input, 'f01');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await Promise.resolve();
    });
    expect(seen.search).toBe('');
    await vi.waitFor(() => {
      expect(rows()).toHaveLength(10);
    });
    expect(seen.search).toBe('?name=f01');
    expect(scroller.textContent).toContain('10 items');
  });

  it('restores the loaded depth and scroll position on Back', async () => {
    await scrollTo(scroller.scrollHeight);
    await vi.waitFor(() => {
      expect(rows()).toHaveLength(200);
    });
    await scrollTo(5000);
    await act(async () => {
      void seen.navigate?.('/browse/r/f005.md');
      await Promise.resolve();
    });
    await vi.waitFor(() => {
      expect(rows()).toHaveLength(100);
    });
    await scrollTo(0);
    await act(async () => {
      void seen.navigate?.(-1);
      await Promise.resolve();
    });
    await vi.waitFor(() => {
      expect(rows()).toHaveLength(200);
      expect(scroller.scrollTop).toBe(5000);
    });
  });
});
