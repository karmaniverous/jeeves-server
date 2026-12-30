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

  it(
    'saves over the version it is given, and shows that text though the file cannot be read again',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A save names the wrong version, so it overwrites what somebody else changed.',
      },
    },
    async () => {
      server.browse.mockResolvedValue({ fileName: 'a.md' });
      // The raw text can't be had: the rendered view's stands in for it.
      server.fileContent.mockImplementation((input: { raw?: string }) =>
        input.raw
          ? Promise.reject(new Error('down'))
          : Promise.resolve({
              fileName: 'a.md',
              content: 'A',
              sha256: 'changed meanwhile',
            }),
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
    },
  );

  it(
    "a save that ends on another file's page leaves that page alone",
    {
      meta: {
        harm: 'data-loss',
        catches:
          "A save that ends after the person moved on puts one file's text into another.",
      },
    },
    async () => {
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
      expect(hook.result.current?.fileRaw?.content).toBe('text of j/b.md');
      await settle(() => {
        read({ fileName: 'x', content: 'newer text of j/b.md' });
      });
      expect(hook.result.current?.fileRaw?.content).toBe(
        'newer text of j/b.md',
      );
      expect(hook.result.current?.fileRendered?.content).toBe('text of j/b.md');
      await hook.unmount();
    },
  );

  it(
    'shows a text that somebody else changed only together with its article',
    {
      meta: {
        harm: 'data-loss',
        catches:
          "The article keeps its old line numbers while the text is newer, so the next delete of a block removes somebody else's lines.",
      },
    },
    async () => {
      server.browse.mockResolvedValue({ fileName: 'a.md' });
      const read = (content: string) => ({
        fileName: 'a.md',
        content,
        sha256: content,
      });
      server.fileContent.mockResolvedValue(read('old'));
      const hook = await renderHook(useProbe, { path: 'j/a.md', query: '' });
      let render: (file: object) => void = () => undefined;
      server.fileContent.mockImplementation((input: { raw?: string }) =>
        input.raw
          ? Promise.resolve(read('theirs'))
          : new Promise((resolve) => {
              render = resolve;
            }),
      );
      const shown = () => [
        hook.result.current?.fileRaw?.content,
        hook.result.current?.fileRendered?.content,
      ];
      await settle(() => void hook.result.current?.refetch('ticked'));
      expect(shown()).toEqual(['old', 'old']);
      await settle(() => {
        render(read('theirs'));
      });
      expect(shown()).toEqual(['theirs', 'theirs']);
      await hook.unmount();
    },
  );
});
