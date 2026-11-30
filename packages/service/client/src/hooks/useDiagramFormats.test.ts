import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderHook } from '@/test/reactHarness';

const client = vi.hoisted(() => ({ linkInfo: vi.fn() }));
vi.mock('@/lib/server', () => ({ client }));

const { useDiagramFormats } = await import('./useDiagramFormats');

/** Link-info's answer for a file with export links in `formats`. */
const info = (formats: string[]) => ({
  exists: true,
  exportLinks: formats.map((format) => ({
    format,
    url: `/x?format=${format}`,
  })),
});

const render = (reqPath: string, type: string | undefined) =>
  renderHook(
    (props: { reqPath: string; type: string | undefined }) =>
      useDiagramFormats(props.reqPath, props.type),
    { reqPath, type },
  );

describe('useDiagramFormats (#283)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("offers exactly link-info's formats for a diagram", async () => {
    client.linkInfo.mockResolvedValue(info(['svg', 'png']));
    const hook = await render('j/a.puml', 'plantuml');
    expect(client.linkInfo).toHaveBeenCalledWith({ '*': 'j/a.puml' });
    expect(hook.result.current).toEqual(['svg', 'png']);
    await hook.unmount();
  });

  it('asks nothing for a file that is not a diagram, or a directory', async () => {
    const md = await render('j/a.md', 'markdown');
    const dir = await render('j/dir', undefined);
    expect(client.linkInfo).not.toHaveBeenCalled();
    expect(md.result.current).toEqual([]);
    expect(dir.result.current).toEqual([]);
    await md.unmount();
    await dir.unmount();
  });

  it('offers nothing when link-info fails or the file is gone', async () => {
    client.linkInfo.mockRejectedValueOnce(new Error('down'));
    const failed = await render('j/a.mmd', '.mmd');
    expect(failed.result.current).toEqual([]);
    client.linkInfo.mockResolvedValueOnce({ exists: false });
    const gone = await render('j/b.mmd', 'mermaid');
    expect(gone.result.current).toEqual([]);
    client.linkInfo.mockResolvedValueOnce({ exists: true });
    const unlisted = await render('j/c.mmd', 'mermaid');
    expect(unlisted.result.current).toEqual([]);
    await failed.unmount();
    await gone.unmount();
    await unlisted.unmount();
  });

  it('drops an answer for a file it no longer shows', async () => {
    let answer: (value: unknown) => void = () => undefined;
    client.linkInfo.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    client.linkInfo.mockResolvedValueOnce(info(['svg']));
    const hook = await render('j/a.mmd', 'mermaid');
    await hook.rerender({ reqPath: 'j/b.puml', type: 'plantuml' });
    answer(info(['svg', 'png', 'pdf']));
    await hook.rerender({ reqPath: 'j/b.puml', type: 'plantuml' });
    expect(hook.result.current).toEqual(['svg']);
    await hook.unmount();
  });

  it("never shows a previous file's formats for the next one", async () => {
    client.linkInfo.mockResolvedValueOnce(info(['svg', 'png', 'pdf']));
    const hook = await render('j/a.mmd', 'mermaid');
    expect(hook.result.current).toEqual(['svg', 'png', 'pdf']);
    let answer: (value: unknown) => void = () => undefined;
    client.linkInfo.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await hook.rerender({ reqPath: 'j/b.puml', type: 'plantuml' });
    expect(hook.result.current).toEqual([]);
    answer(info(['svg']));
    await hook.rerender({ reqPath: 'j/b.puml', type: 'plantuml' });
    expect(hook.result.current).toEqual(['svg']);
    await hook.unmount();
  });
});
