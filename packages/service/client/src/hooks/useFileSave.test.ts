import { ServerError } from '@karmaniverous/jeeves-server-sdk';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderHook, settle } from '@/test/reactHarness';

const server = vi.hoisted(() => ({ fileWrite: vi.fn() }));
vi.mock('@/lib/server', () => ({ server }));

const { useFileSave } = await import('./useFileSave');

/** The file on the server: a write over another version is refused. */
let disk: string;
const shaOf = (text: string) => `sha of ${text}`;

const setEditing = vi.fn();
const onWritten = vi.fn();
const refetch = vi.fn();

const useProbe = ({ sha256 }: { sha256: string | undefined }) =>
  useFileSave({ reqPath: 'j/a', sha256, setEditing, onWritten, refetch });

/** The page with the editor opened over what is on the server. */
async function openEditor() {
  const hook = await renderHook(useProbe, { sha256: shaOf(disk) });
  hook.result.current?.setEditing(true);
  setEditing.mockClear();
  return hook;
}

beforeEach(() => {
  vi.resetAllMocks();
  refetch.mockResolvedValue(undefined);
  disk = 'A';
  server.fileWrite.mockImplementation(
    async (input: { content: string; expectedSha256?: string }) => {
      await Promise.resolve();
      if (input.expectedSha256 && input.expectedSha256 !== shaOf(disk))
        throw new ServerError({
          code: 'SERVER_CONFLICT',
          status: 409,
          message: 'write with the new sha256',
        });
      disk = input.content;
      return { ok: true, sha256: shaOf(disk) };
    },
  );
});

describe('useFileSave', () => {
  it('writes, shows the text, closes the editor, then reads the file again', async () => {
    const hook = await openEditor();
    // The editor closes without waiting for the page to be read again.
    refetch.mockReturnValue(new Promise(() => undefined));
    await settle(() => void hook.result.current?.handleSave('B'));
    expect(disk).toBe('B');
    expect(onWritten).toHaveBeenCalledExactlyOnceWith('B', shaOf('B'));
    expect(setEditing).toHaveBeenCalledExactlyOnceWith(false);
    expect(refetch).toHaveBeenCalledOnce();
    await hook.unmount();
  });

  it('never writes over a change made since the editor opened, though the page has read it', async () => {
    const hook = await openEditor();
    disk = 'theirs';
    await hook.rerender({ sha256: shaOf('theirs') });
    await expect(hook.result.current?.handleSave('B')).rejects.toThrow(
      /^the file changed since you opened it/,
    );
    expect(disk).toBe('theirs');
    expect(setEditing).not.toHaveBeenCalled();
    // Read again, so cancelling and editing again opens their text.
    expect(refetch).toHaveBeenCalledOnce();
    hook.result.current?.setEditing(true);
    await settle(() => void hook.result.current?.handleSave('both'));
    expect(disk).toBe('both');
    await hook.unmount();
  });

  it('a save asked for during another waits, and writes over it', async () => {
    const hook = await openEditor();
    const save = hook.result.current!.handleSave;
    await settle(() => {
      void save('B');
      void save('B and more');
    });
    expect(disk).toBe('B and more');
    await hook.unmount();
  });

  it('keeps the editor open, with the reason, for a config the server refuses to load; the repair saves', async () => {
    const hook = await openEditor();
    disk = 'broken';
    server.fileWrite.mockResolvedValueOnce({
      ok: true,
      sha256: shaOf('broken'),
      config: { loaded: false, error: 'Not a JSON object' },
    });
    await expect(hook.result.current?.handleSave('broken')).resolves.toBe(
      "Saved, but the server can't load this config and keeps its earlier settings: Not a JSON object",
    );
    expect(setEditing).not.toHaveBeenCalled();
    await expect(
      hook.result.current?.handleSave('repaired'),
    ).resolves.toBeUndefined();
    expect(disk).toBe('repaired');
    expect(setEditing).toHaveBeenCalledExactlyOnceWith(false);
    await hook.unmount();
  });

  it('passes any other failure on, and the next save goes through', async () => {
    const hook = await openEditor();
    server.fileWrite.mockRejectedValueOnce(new Error('down'));
    await expect(hook.result.current?.handleSave('B')).rejects.toThrow('down');
    expect(refetch).not.toHaveBeenCalled();
    await settle(() => void hook.result.current?.handleSave('B'));
    expect(disk).toBe('B');
    await hook.unmount();
  });

  it('names no version for a file whose version the page was not told', async () => {
    const hook = await renderHook(useProbe, { sha256: undefined });
    hook.result.current?.setEditing(true);
    await settle(() => void hook.result.current?.handleSave('B'));
    expect(server.fileWrite).toHaveBeenCalledExactlyOnceWith({
      '*': 'j/a',
      content: 'B',
    });
    await hook.unmount();
  });
});
