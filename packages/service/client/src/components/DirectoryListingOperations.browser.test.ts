/**
 * The folder listing's file and folder operations in real Chromium (Decision 39; T12c): an insider sees New file, New folder and a menu on every row, a viewer who isn't sees none, and the listing reloads its first batch after an entry is deleted or created. The server is the fake folder of `test/listingHarness.ts` plus mocked operations.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { fakeBrowse } from '@/test/listingHarness';
import { type ListingPage, mountListing } from '@/test/listingPage';
import {
  consequences,
  control,
  nameInput,
  preview,
} from '@/test/operationsHarness';

const server = vi.hoisted(() => ({
  browse: vi.fn(),
  pathDelete: vi.fn(),
  directoryCreate: vi.fn(),
}));
vi.mock('@/lib/server', () => ({ server, client: server }));

let page: ListingPage;

/** Mount the listing and wait for its first batch. */
async function open(isInsider: boolean) {
  server.browse.mockImplementation(fakeBrowse);
  sessionStorage.clear();
  page = await mountListing(isInsider);
  await vi.waitFor(() => {
    expect(page.rows()).toHaveLength(100);
  });
}

/** Click a control once it is shown. */
async function click(label: string) {
  await vi.waitFor(() => {
    expect(control(label)).toBeDefined();
  });
  await userEvent.click(control(label) as HTMLElement);
}

afterEach(() => {
  page.unmount();
  vi.clearAllMocks();
});

describe('operations in the folder listing', () => {
  it('shows an insider the toolbar and a menu per row', async () => {
    await open(true);
    expect(control('New file')).toBeDefined();
    expect(control('New folder')).toBeDefined();
    expect(control('Actions for f000.md')).toBeDefined();
  });

  it('shows no operations to a viewer who is not an insider', async () => {
    await open(false);
    expect(control('New folder')).toBeUndefined();
    expect(control('Actions for f000.md')).toBeUndefined();
  });

  it('reloads the listing after a delete', async () => {
    await open(true);
    server.pathDelete.mockImplementation((input: { dryRun?: boolean }) =>
      Promise.resolve(
        input.dryRun ? preview(['/r/f000.md']) : { deleted: 1, paths: [] },
      ),
    );
    const before = server.browse.mock.calls.length;
    await click('Actions for f000.md');
    await click('Delete');
    await vi.waitFor(() => {
      expect(consequences()).not.toEqual([]);
    });
    await click('Delete');
    await vi.waitFor(() => {
      expect(server.browse.mock.calls.length).toBe(before + 1);
    });
    expect(server.browse).toHaveBeenLastCalledWith(
      expect.objectContaining({ '*': 'r', limit: 100 }),
    );
  });

  it('reloads the listing after New folder', async () => {
    await open(true);
    server.directoryCreate.mockResolvedValue({ created: '/r/n' });
    const before = server.browse.mock.calls.length;
    await click('New folder');
    await userEvent.type(nameInput() as HTMLInputElement, 'n');
    await click('Create');
    await vi.waitFor(() => {
      expect(server.browse.mock.calls.length).toBe(before + 1);
    });
    expect(server.directoryCreate).toHaveBeenCalledWith({ '*': 'r/n' });
  });
});
