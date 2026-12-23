/**
 * The folder listing view in real Chromium (Decision 40; T10b harness): the header stays pinned while the list scrolls, the count is announced, the next batch loads as the user nears the bottom and from Load more (also after a failed batch), and Back loads to the remembered depth and restores the scroll position, each folder of the history keeping its own. The server is a fake folder of 250 files (`test/listingHarness.ts`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeBrowse } from '@/test/listingHarness';
import { type ListingPage, mountListing } from '@/test/listingPage';
import { waitFor } from '@/test/waitFor';

const server = vi.hoisted(() => ({ browse: vi.fn() }));
vi.mock('@/lib/server', () => ({ server, client: server }));

let page: ListingPage;

beforeEach(async () => {
  server.browse.mockImplementation(fakeBrowse);
  sessionStorage.clear();
  page = await mountListing();
  await waitFor(() => {
    if (page.rows().length !== 100)
      throw new Error('the listing has not loaded');
  });
});

afterEach(() => {
  page.unmount();
  vi.clearAllMocks();
});

/** Scroll to the bottom and wait for the second batch. */
async function loadSecondBatch() {
  await page.scrollTo(page.scroller.scrollHeight);
  await waitFor(() => {
    expect(page.rows()).toHaveLength(200);
  });
}

describe('the folder listing in a browser', () => {
  it('keeps the header pinned while the rows scroll', async () => {
    await page.scrollTo(1500);
    expect(page.scroller.scrollTop).toBe(1500);
    const top = page.header('Name').getBoundingClientRect().top;
    const scrollerTop = page.scroller.getBoundingClientRect().top;
    expect(Math.abs(top - scrollerTop)).toBeLessThan(1);
  });

  it('announces the count in a status region', () => {
    const status = page.scroller.querySelector('[role="status"]');
    expect(status?.textContent).toBe('Showing 100 of 250 items');
  });

  it('loads the next batch as the user nears the bottom', async () => {
    await loadSecondBatch();
    expect(server.browse).toHaveBeenCalledWith(
      expect.objectContaining({ cursor: '100', limit: 100 }),
    );
    expect(page.scroller.textContent).toContain('Showing 200 of 250 items');
  });

  it('loads the next batch from Load more', async () => {
    await page.click(page.button('Load more'));
    await waitFor(() => {
      expect(page.rows()).toHaveLength(200);
    });
  });

  it('shows a failed batch and loads it again from Load more', async () => {
    server.browse.mockRejectedValueOnce(new Error('offline'));
    await page.click(page.button('Load more'));
    await waitFor(() => {
      expect(page.scroller.textContent).toContain('Error: offline');
    });
    expect(page.rows()).toHaveLength(100);
    await page.click(page.button('Load more'));
    await waitFor(() => {
      expect(page.rows()).toHaveLength(200);
    });
    expect(page.scroller.textContent).not.toContain('Error:');
  });

  it('restores the loaded depth and scroll position on Back', async () => {
    await loadSecondBatch();
    await page.scrollTo(5000);
    await page.go('/browse/r/f005.md');
    await waitFor(() => {
      expect(page.rows()).toHaveLength(100);
    });
    await page.scrollTo(0);
    await page.go(-1);
    await waitFor(() => {
      expect(page.rows()).toHaveLength(200);
      expect(page.scroller.scrollTop).toBe(5000);
    });
  });

  it('keeps a scroll made in the frame the user leaves the folder', async () => {
    await page.scrollAndLeave(1200, '/browse/r/f005.md');
    await waitFor(() => {
      expect(page.scroller.scrollTop).toBe(0);
    });
    await page.go(-1);
    await waitFor(() => {
      expect(page.scroller.scrollTop).toBe(1200);
    });
  });

  it('opens a subfolder at the top, and each folder keeps its own place', async () => {
    await loadSecondBatch();
    await page.scrollTo(5000);
    await page.go('/browse/r/sub');
    await waitFor(() => {
      expect(page.rows()).toHaveLength(100);
      expect(page.scroller.scrollTop).toBe(0);
    });
    await page.scrollTo(800);
    await page.go(-1);
    await waitFor(() => {
      expect(page.rows()).toHaveLength(200);
      expect(page.scroller.scrollTop).toBe(5000);
    });
    await page.go(1);
    await waitFor(() => {
      expect(page.rows()).toHaveLength(100);
      expect(page.scroller.scrollTop).toBe(800);
    });
  });
});
