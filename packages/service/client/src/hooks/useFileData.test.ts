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
    "a file that answers late isn't shown on the next one's page",
    {
      meta: {
        harm: 'data-loss',
        catches:
          "The page of one file shows another's article, and a box ticked there is changed in the wrong file.",
      },
    },
    async () => {
      server.browse.mockResolvedValue({ fileName: 'x' });
      const late: (() => void)[] = [];
      server.fileContent.mockImplementation((input: { '*': string }) => {
        const reply = { fileName: 'x', content: `text of ${input['*']}` };
        if (input['*'] === 'j/b.md') return Promise.resolve(reply);
        return new Promise((resolve) => {
          late.push(() => {
            resolve(reply);
          });
        });
      });
      const hook = await renderHook(useProbe, { path: 'j/a.md', query: '' });
      await settle();
      await hook.rerender({ path: 'j/b.md', query: '' });
      await settle(() => {
        late.forEach((answer) => {
          answer();
        });
      });
      expect(late).toHaveLength(2);
      expect(hook.result.current?.fileRaw?.content).toBe('text of j/b.md');
      expect(hook.result.current?.fileRendered?.content).toBe('text of j/b.md');
      await hook.unmount();
    },
  );
});
