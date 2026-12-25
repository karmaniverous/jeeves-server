import { ServerError } from '@karmaniverous/jeeves-server-sdk';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderHook, settle } from '@/test/reactHarness';

const server = vi.hoisted(() => ({
  drives: vi.fn(),
  browse: vi.fn(),
  fileContent: vi.fn(),
  fileWrite: vi.fn(),
}));
vi.mock('@/lib/server', () => ({ server }));

const { useFileData } = await import('./useFileData');

interface Props {
  path: string;
  query: string;
}
const useProbe = ({ path, query }: Props) =>
  useFileData(path, new URLSearchParams(query));

describe('useFileData', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    server.browse.mockResolvedValue({ entries: [] });
  });

  it('reloads on a path change only, with the tab current at that moment', async () => {
    const hook = await renderHook(useProbe, { path: 'j/a', query: '' });
    expect(server.browse).toHaveBeenCalledExactlyOnceWith({
      '*': 'j/a',
      limit: 100,
    });
    expect(hook.result.current?.viewTab).toBe('rendered');

    // A tab param change alone doesn't reload (nor reset the view tab).
    await hook.rerender({ path: 'j/a', query: 'tab=raw' });
    expect(server.browse).toHaveBeenCalledOnce();
    expect(hook.result.current?.viewTab).toBe('rendered');

    // The next path change loads with the latest params: the tab, and a
    // folder's first batch sorted and filtered as the URL says.
    await hook.rerender({ path: 'j/b', query: 'tab=raw&sort=size&name=x' });
    expect(server.browse).toHaveBeenLastCalledWith({
      '*': 'j/b',
      sort: 'size',
      name: 'x',
      limit: 100,
    });
    expect(server.browse).toHaveBeenCalledTimes(2);
    expect(hook.result.current?.viewTab).toBe('raw');
    expect(hook.result.current?.directory).toEqual({ entries: [] });
    await hook.unmount();
  });

  it("drops a folder's answer that arrives after the next folder's", async () => {
    const answers: ((listing: { entries: never[]; path: string }) => void)[] =
      [];
    server.browse.mockImplementation(
      () =>
        new Promise((resolve) => {
          answers.push(resolve);
        }),
    );
    const hook = await renderHook(useProbe, { path: 'j/b', query: '' });
    await hook.rerender({ path: 'j/c', query: '' });
    await settle(() => {
      answers[1]?.({ entries: [], path: 'j/c' });
    });
    await settle(() => {
      answers[0]?.({ entries: [], path: 'j/b' });
    });
    expect(hook.result.current?.directoryPath).toBe('j/c');
    expect(hook.result.current?.directory).toEqual({
      entries: [],
      path: 'j/c',
    });
    await hook.unmount();
  });

  it('loads drives at the root', async () => {
    server.drives.mockResolvedValue([{ name: 'j' }]);
    const hook = await renderHook(useProbe, { path: '', query: '' });
    expect(server.drives).toHaveBeenCalledOnce();
    expect(hook.result.current?.drives).toEqual([{ name: 'j' }]);
    await hook.unmount();
  });

  it('loads a file raw and rendered', async () => {
    server.browse.mockResolvedValue({ fileName: 'a.md' });
    server.fileContent.mockImplementation((input: { raw?: string }) =>
      Promise.resolve({ fileName: 'a.md', type: input.raw ? 'raw' : 'html' }),
    );
    const hook = await renderHook(useProbe, { path: 'j/a.md', query: '' });
    expect(server.fileContent).toHaveBeenCalledWith({
      '*': 'j/a.md',
      raw: '1',
    });
    expect(server.fileContent).toHaveBeenCalledWith({ '*': 'j/a.md' });
    expect(hook.result.current?.fileRaw).toEqual({
      fileName: 'a.md',
      type: 'raw',
    });
    expect(hook.result.current?.fileRendered).toEqual({
      fileName: 'a.md',
      type: 'html',
    });
    await hook.unmount();
  });

  it('saves over the version it is given, and shows that text though the file cannot be read again', async () => {
    server.browse.mockResolvedValue({ fileName: 'a.md' });
    // The raw text can't be had: the rendered view's stands in for it.
    server.fileContent.mockImplementation((input: { raw?: string }) =>
      input.raw
        ? Promise.reject(new Error('down'))
        : Promise.resolve({ fileName: 'a.md', content: 'A', sha256: 'opened' }),
    );
    server.fileWrite.mockResolvedValue({ ok: true, sha256: 'written' });
    const hook = await renderHook(useProbe, { path: 'j/a.md', query: '' });
    await settle(() => void hook.result.current?.handleSave('B', 'opened'));
    expect(server.fileWrite).toHaveBeenCalledExactlyOnceWith({
      '*': 'j/a.md',
      content: 'B',
      expectedSha256: 'opened',
    });
    expect(hook.result.current?.fileRaw).toMatchObject({
      content: 'B',
      sha256: 'written',
    });
    await hook.unmount();
  });

  it('reads the file again after a refused save', async () => {
    let content = 'A';
    server.browse.mockResolvedValue({ fileName: 'a.md' });
    server.fileContent.mockImplementation(() =>
      Promise.resolve({ fileName: 'a.md', content }),
    );
    server.fileWrite.mockRejectedValue(new Error('refused'));
    const hook = await renderHook(useProbe, { path: 'j/a.md', query: '' });
    content = 'theirs';
    await settle(() => {
      hook.result.current?.handleSave('B', 'old').catch(() => undefined);
    });
    expect(hook.result.current?.fileRaw?.content).toBe('theirs');
    await hook.unmount();
  });

  it("a save that ends on another file's page leaves that page alone", async () => {
    server.browse.mockResolvedValue({ fileName: 'x' });
    server.fileContent.mockImplementation((input: { '*': string }) =>
      Promise.resolve({ fileName: 'x', content: `text of ${input['*']}` }),
    );
    let written: (reply: object) => void = () => undefined;
    server.fileWrite.mockReturnValue(
      new Promise((resolve) => {
        written = resolve;
      }),
    );
    const hook = await renderHook(useProbe, { path: 'j/a.md', query: '' });
    await settle(() => void hook.result.current?.handleSave('B', 'old'));
    await hook.rerender({ path: 'j/b.md', query: '' });
    // That page is being read again itself as the save ends.
    let read: (file: object) => void = () => undefined;
    server.fileContent.mockReturnValueOnce(
      new Promise((resolve) => {
        read = resolve;
      }),
    );
    await settle(() => void hook.result.current?.refetch());
    await settle(() => {
      written({ ok: true, sha256: 'written' });
    });
    await settle(() => {
      read({ fileName: 'x', content: 'newer text of j/b.md' });
    });
    expect(hook.result.current?.fileRaw?.content).toBe('newer text of j/b.md');
    expect(hook.result.current?.fileRendered?.content).toBe('text of j/b.md');
    await hook.unmount();
  });

  it("drops an earlier re-read's answer that arrives after a later one's", async () => {
    server.browse.mockResolvedValue({ fileName: 'a.md' });
    server.fileContent.mockResolvedValue({ fileName: 'a.md', content: '0' });
    const hook = await renderHook(useProbe, { path: 'j/a.md', query: '' });
    let late: (file: object) => void = () => undefined;
    server.fileContent.mockReturnValueOnce(
      new Promise((resolve) => {
        late = resolve;
      }),
    );
    await settle(() => void hook.result.current?.refetch());
    server.fileContent.mockResolvedValue({ fileName: 'a.md', content: '2' });
    await settle(() => void hook.result.current?.refetch());
    await settle(() => {
      late({ fileName: 'a.md', content: '1' });
    });
    expect(hook.result.current?.fileRaw?.content).toBe('2');
    await hook.unmount();
  });

  it('shows a failed load by its code: Unauthorized, else the server message', async () => {
    server.browse.mockRejectedValue(
      new ServerError({ code: 'SERVER_NOT_FOUND', status: 404, message: 'x' }),
    );
    server.fileContent.mockImplementation((input: { raw?: string }) =>
      Promise.reject(
        input.raw
          ? new ServerError({
              code: 'SERVER_NOT_FOUND',
              status: 404,
              message: 'Not found: j/a.md',
            })
          : new ServerError({
              code: 'SERVER_UNAUTHORIZED',
              status: 401,
              message: 'Authentication required',
            }),
      ),
    );
    const hook = await renderHook(useProbe, { path: 'j/a.md', query: '' });
    expect(hook.result.current?.error).toBe('Not found: j/a.md');
    expect(hook.result.current?.renderError).toBe('Unauthorized');
    await hook.unmount();
  });
});
