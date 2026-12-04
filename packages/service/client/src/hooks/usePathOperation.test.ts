/**
 * The operation dialog's 409 (T30, #351 findings 5 and 26): a copy, move or
 * rename onto a taken name offers a free one; a rename to the entry's own
 * name shows the server's message and offers none, since nothing would
 * change.
 */
import { ServerError } from '@karmaniverous/jeeves-server-sdk';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderHook, settle } from '@/test/reactHarness';

const server = vi.hoisted(() => ({
  pathCopy: vi.fn(),
  pathMove: vi.fn(),
  pathRename: vi.fn(),
  pathDelete: vi.fn(),
}));
vi.mock('@/lib/server', () => ({ server }));
const freeName = vi.hoisted(() => ({ firstFreeName: vi.fn() }));
vi.mock('@/lib/freeName', () => freeName);

const { usePathOperation } = await import('./usePathOperation');

type Operation = Parameters<typeof usePathOperation>[0];

/** Render the hook, review a target, and return its state after. */
async function reviewed(
  operation: Operation,
  source: string,
  target: { folder: string; name: string },
) {
  const hook = await renderHook(() => usePathOperation(operation, source), {});
  await settle(() => {
    void hook.result.current?.review(target);
  });
  const state = hook.result.current;
  await hook.unmount();
  return state;
}

const taken = (message: string) =>
  new ServerError({ code: 'SERVER_CONFLICT', status: 409, message });

describe('usePathOperation after a 409', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    freeName.firstFreeName.mockResolvedValue('a (copy).md');
  });

  it('offers a free name for a copy onto its own folder and name', async () => {
    server.pathCopy.mockRejectedValue(taken('/j/r/a.md already exists'));
    const state = await reviewed('copy', 'j/r/a.md', {
      folder: 'j/r',
      name: 'a.md',
    });
    expect(state?.suggestion).toBe('a (copy).md');
    expect(freeName.firstFreeName).toHaveBeenCalledWith('j/r', 'a.md');
  });

  it("offers none for a rename to the entry's own name, showing the server's message", async () => {
    const message = '/j/r/a.md already has that name: nothing would change';
    server.pathRename.mockRejectedValue(taken(message));
    const state = await reviewed('rename', 'j/r/a.md', {
      folder: 'j/r',
      name: 'a.md',
    });
    expect(state?.suggestion).toBeNull();
    expect(state?.error).toContain('nothing would change');
    expect(freeName.firstFreeName).not.toHaveBeenCalled();
  });

  it('still offers one for a rename onto another taken name', async () => {
    server.pathRename.mockRejectedValue(taken('/j/r/b.md already exists'));
    await reviewed('rename', 'j/r/a.md', {
      folder: 'j/r',
      name: 'b.md',
    });
    expect(freeName.firstFreeName).toHaveBeenCalledWith('j/r', 'b.md');
  });
});
