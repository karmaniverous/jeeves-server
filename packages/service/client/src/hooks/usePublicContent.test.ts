/**
 * `usePublicContent`: loads a public page, and when the slug changes shows loading at once instead of the previous page under the new slug (#357 review).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderHook, settle } from '@/test/reactHarness';

const client = vi.hoisted(() => ({ publicContent: vi.fn() }));
vi.mock('@/lib/server', () => ({ client }));

const { usePublicContent } = await import('./usePublicContent');

/** A page as the server answers it. */
const page = (slug: string) => ({ path: slug, html: `<p>${slug}</p>` });

describe('usePublicContent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows loading, not the previous page, as soon as the slug changes', async () => {
    let finish: (value: unknown) => void = () => undefined;
    client.publicContent
      .mockResolvedValueOnce(page('privacy'))
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      );
    const hook = await renderHook(({ slug }) => usePublicContent(slug), {
      slug: 'privacy',
    });
    await settle();
    expect(hook.result.current).toMatchObject({
      file: page('privacy'),
      loading: false,
    });
    await hook.rerender({ slug: 'terms' });
    expect(hook.result.current).toEqual({
      file: null,
      loading: true,
      error: null,
    });
    finish(page('terms'));
    await settle();
    expect(hook.result.current).toMatchObject({
      file: page('terms'),
      loading: false,
    });
    expect(client.publicContent).toHaveBeenLastCalledWith({ slug: 'terms' });
  });
});
