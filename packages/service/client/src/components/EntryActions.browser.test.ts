/**
 * Delete, Copy, Move and Rename in real Chromium (Decisions 39, 44; next-file-operations.md, Web UI): each opens a dialog that shows the server's `dryRun` preview first and sends `userConfirmed: true` only when the user confirms; Copy and Move pick a destination folder; a taken name offers a free one; New file and New folder create in the folder. The server is a set of mocks.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import {
  alertText,
  consequences,
  control,
  dialog,
  mountControls,
  nameInput,
  preview,
  reported,
  serverError,
  unmountControls,
} from '@/test/operationsHarness';

const server = vi.hoisted(() => ({
  pathDelete: vi.fn(),
  pathCopy: vi.fn(),
  pathMove: vi.fn(),
  pathRename: vi.fn(),
  fileCreate: vi.fn(),
  directoryCreate: vi.fn(),
  linkInfo: vi.fn(),
  drives: vi.fn(),
  browse: vi.fn(),
}));
vi.mock('@/lib/server', () => ({ server, client: server }));

afterEach(() => {
  unmountControls();
  vi.clearAllMocks();
});

/** Click a control once it is shown. */
async function click(label: string) {
  await vi.waitFor(() => {
    expect(control(label)).toBeDefined();
  });
  await userEvent.click(control(label) as HTMLElement);
}

/** Replace the name in the dialog. */
async function typeName(name: string) {
  const input = nameInput() as HTMLInputElement;
  await userEvent.clear(input);
  await userEvent.type(input, name);
}

describe('Delete from a listing row', () => {
  it('shows the preview, then deletes only when confirmed', async () => {
    server.pathDelete.mockImplementation((input: { dryRun?: boolean }) =>
      Promise.resolve(
        input.dryRun
          ? preview(['/r/docs'])
          : { deleted: 4, paths: ['/r/docs'] },
      ),
    );
    await mountControls('menu', 'r/docs');
    await click('Actions for docs');
    await click('Delete');
    await vi.waitFor(() => {
      expect(consequences()[0]).toBe(
        '/r/docs and everything in it: 4 items (5 B).',
      );
    });
    expect(consequences()).toContain(
      'Share links to /r/docs will stop working.',
    );
    expect(server.pathDelete).toHaveBeenCalledTimes(1);
    expect(server.pathDelete).toHaveBeenCalledWith({
      '*': 'r/docs',
      dryRun: true,
    });
    await click('Delete');
    await vi.waitFor(() => {
      expect(reported.done).toEqual([
        { operation: 'delete', source: 'r/docs', target: 'r/docs' },
      ]);
    });
    expect(server.pathDelete).toHaveBeenLastCalledWith({
      '*': 'r/docs',
      userConfirmed: true,
    });
    expect(dialog()).toBeNull();
  });

  it('deletes nothing when cancelled', async () => {
    server.pathDelete.mockResolvedValue(preview(['/r/a.md']));
    await mountControls('menu', 'r/a.md');
    await click('Actions for a.md');
    await click('Delete');
    await vi.waitFor(() => {
      expect(consequences()).not.toEqual([]);
    });
    await click('Cancel');
    expect(server.pathDelete).toHaveBeenCalledTimes(1);
    expect(reported.done).toEqual([]);
  });
});

describe('Rename on the file page', () => {
  it('reviews the new name, then renames', async () => {
    server.pathRename.mockImplementation((input: { dryRun?: boolean }) =>
      Promise.resolve(
        input.dryRun
          ? preview(['/r/a.md', '/r/b.md'])
          : { renamed: 1, from: '/r/a.md', to: '/r/b.md' },
      ),
    );
    await mountControls('buttons', 'r/a.md');
    await click('Rename');
    await typeName('b.md');
    await click('Review');
    await vi.waitFor(() => {
      expect(consequences()[0]).toBe('/r/a.md → /r/b.md: 4 items (5 B).');
    });
    await click('Rename');
    await vi.waitFor(() => {
      expect(reported.done).toEqual([
        { operation: 'rename', source: 'r/a.md', target: 'r/b.md' },
      ]);
    });
    expect(server.pathRename).toHaveBeenLastCalledWith({
      '*': 'r/a.md',
      name: 'b.md',
      userConfirmed: true,
    });
  });

  it('drops the preview when the name changes, so the new name is reviewed', async () => {
    server.pathRename.mockResolvedValue(preview(['/r/a.md', '/r/b.md']));
    await mountControls('buttons', 'r/a.md');
    await click('Rename');
    await typeName('b.md');
    await click('Review');
    await vi.waitFor(() => {
      expect(consequences()).not.toEqual([]);
    });
    await userEvent.type(nameInput() as HTMLInputElement, 'x');
    expect(consequences()).toEqual([]);
    expect(control('Review')).toBeDefined();
  });

  it('never confirms a target whose review answered after the name changed', async () => {
    let answer: (value: unknown) => void = () => undefined;
    server.pathRename.mockImplementation(
      (input: { name: string; dryRun?: boolean }) =>
        input.dryRun && input.name === 'b.md'
          ? new Promise((resolve) => {
              answer = resolve;
            })
          : Promise.resolve(
              input.dryRun
                ? preview(['/r/a.md', `/r/${input.name}`])
                : { renamed: 1, from: '/r/a.md', to: `/r/${input.name}` },
            ),
    );
    await mountControls('buttons', 'r/a.md');
    await click('Rename');
    await typeName('b.md');
    await click('Review');
    await typeName('c.md');
    answer(preview(['/r/a.md', '/r/b.md']));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(consequences()).toEqual([]);
    await click('Review');
    await vi.waitFor(() => {
      expect(consequences()[0]).toBe('/r/a.md → /r/c.md: 4 items (5 B).');
    });
    await click('Rename');
    await vi.waitFor(() => {
      expect(server.pathRename).toHaveBeenLastCalledWith({
        '*': 'r/a.md',
        name: 'c.md',
        userConfirmed: true,
      });
    });
  });

  it('offers a free name when the name is taken (409)', async () => {
    server.pathCopy.mockRejectedValue(
      serverError(409, 'SERVER_CONFLICT', '/r/a.md already exists'),
    );
    server.linkInfo.mockImplementation((input: { '*': string }) =>
      Promise.resolve({ exists: input['*'] === 'r/a (copy).md' }),
    );
    server.drives.mockResolvedValue([]);
    server.browse.mockResolvedValue({ entries: [] });
    await mountControls('buttons', 'r/a.md');
    await click('Copy');
    await click('Review');
    await vi.waitFor(() => {
      expect(alertText()).toBe('/r/a.md already exists');
    });
    await click('Use “a (2).md”');
    expect(nameInput()?.value).toBe('a (2).md');
  });
});

describe('Move with the folder picker', () => {
  it('moves into the folder picked', async () => {
    server.browse.mockImplementation((input: { '*': string }) =>
      Promise.resolve({
        entries:
          input['*'] === 'r' ? [{ name: 'dest', type: 'directory' }] : [],
      }),
    );
    server.pathMove.mockImplementation((input: { dryRun?: boolean }) =>
      Promise.resolve(
        input.dryRun
          ? preview(['/r/a.md', '/r/dest/a.md'], true)
          : { moved: 1, from: '/r/a.md', to: '/r/dest/a.md' },
      ),
    );
    await mountControls('buttons', 'r/a.md');
    await click('Move');
    await click('dest');
    await click('Review');
    await vi.waitFor(() => {
      expect(consequences()).toContain(
        'This move crosses drives: every byte is copied, then the source is deleted, which takes longer.',
      );
    });
    expect(server.browse).toHaveBeenCalledWith({
      '*': 'r',
      type: 'folders',
      limit: 500,
    });
    await click('Move');
    await vi.waitFor(() => {
      expect(server.pathMove).toHaveBeenLastCalledWith({
        '*': 'r/a.md',
        destination: '/r/dest',
        name: 'a.md',
        userConfirmed: true,
      });
    });
  });
});

describe('New file and New folder', () => {
  it('creates a folder in the folder shown', async () => {
    server.directoryCreate.mockResolvedValue({ created: '/r/new' });
    await mountControls('toolbar', 'r');
    await click('New folder');
    await userEvent.type(nameInput() as HTMLInputElement, 'new');
    await click('Create');
    await vi.waitFor(() => {
      expect(reported.created).toEqual(['r/new']);
    });
    expect(server.directoryCreate).toHaveBeenCalledWith({ '*': 'r/new' });
  });

  it('shows the server’s message when the name is taken', async () => {
    server.fileCreate.mockRejectedValue(
      serverError(409, 'SERVER_CONFLICT', '/r/a.md already exists'),
    );
    await mountControls('toolbar', 'r');
    await click('New file');
    await userEvent.type(nameInput() as HTMLInputElement, 'a.md');
    await click('Create');
    await vi.waitFor(() => {
      expect(alertText()).toBe('/r/a.md already exists');
    });
    expect(reported.created).toEqual([]);
  });

  it('offers a free name after a 409', async () => {
    server.fileCreate.mockRejectedValue(
      serverError(409, 'SERVER_CONFLICT', '/r/a.md already exists'),
    );
    server.linkInfo.mockImplementation((input: { '*': string }) =>
      Promise.resolve({ exists: input['*'] === 'r/a (copy).md' }),
    );
    await mountControls('toolbar', 'r');
    await click('New file');
    await userEvent.type(nameInput() as HTMLInputElement, 'a.md');
    await click('Create');
    await click('Use “a (2).md”');
    expect(nameInput()?.value).toBe('a (2).md');
  });
});
