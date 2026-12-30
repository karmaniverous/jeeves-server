import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderHook, settle } from '@/test/reactHarness';

const server = vi.hoisted(() => ({ fileMutate: vi.fn() }));
vi.mock('@/lib/server', () => ({ server }));

const { useTaskCheckboxes } = await import('./useTaskCheckboxes');

const onError = vi.fn();
const refetch = vi.fn(() => Promise.resolve());

/** An article with one box that isn't ticked, of version `v0`. */
async function openArticle() {
  const article = document.createElement('article');
  const html = '<input type="checkbox" data-checkbox-index="0">';
  article.innerHTML = html;
  document.body.append(article);
  const hook = await renderHook(() => {
    useTaskCheckboxes({ current: article }, html, true, 'j/a.md', {
      version: 'v0',
      refetch,
      onError,
    });
  }, undefined);
  return {
    box: article.querySelector('input')!,
    close: async () => {
      await hook.unmount();
      article.remove();
    },
  };
}

describe('useTaskCheckboxes', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    refetch.mockResolvedValue(undefined);
  });

  const saved = () => Promise.resolve({ ok: true });
  const failed = () => Promise.reject(new Error('disk full'));

  it.each([
    ['goes back when it cannot be saved', [failed], false],
    [
      'keeps a newer click when an older one fails',
      [failed, saved, saved],
      true,
    ],
    [
      'goes back to what is saved when two clicks fail',
      [failed, failed],
      false,
    ],
    ['goes back to the click that was saved', [saved, failed], true],
  ])(
    'a box %s',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'A box shows something else than what is saved.',
      },
    },
    async (_name, replies, shows) => {
      for (const reply of replies)
        server.fileMutate.mockImplementationOnce(reply);
      const { box, close } = await openArticle();
      await settle(() => {
        for (const _ of replies) box.click();
      });
      expect(box.checked).toBe(shows);
      expect(onError.mock.calls).toEqual(
        replies.filter((r) => r === failed).map(() => ['disk full']),
      );
      await close();
    },
  );

  it.each([
    ['only the raw text when nobody else changed the file', 'v1', 'v2'],
    ['the whole file when somebody did', 'theirs', undefined],
  ])(
    'after two ticks reads %s',
    {
      meta: {
        harm: 'data-loss',
        catches:
          "Somebody else's change moves the lines while the article keeps the old ones, so the next block edit or delete hits the wrong lines.",
      },
    },
    async (_name, previousSha256, ticked) => {
      server.fileMutate
        .mockResolvedValueOnce({ ok: true, previousSha256: 'v0', sha256: 'v1' })
        .mockResolvedValueOnce({ ok: true, previousSha256, sha256: 'v2' });
      const { box, close } = await openArticle();
      await settle(() => {
        box.click();
        box.click();
      });
      expect(refetch).toHaveBeenCalledExactlyOnceWith(ticked);
      await close();
    },
  );
});
