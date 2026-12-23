import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderHook, settle } from '@/test/reactHarness';

const server = vi.hoisted(() => ({ systemStatus: vi.fn() }));
vi.mock('@/lib/server', () => ({ server }));

const { useSystemStatus } = await import('./useSystemStatus');
const { SYSTEM_STATUS_REFRESH_MS } = await import('@/lib/systemStatus');

const reply = (checkedAt: string) => ({ checkedAt, components: [] });

/** A pending systemStatus call, resolved by hand. */
function pending() {
  let resolve: (value: unknown) => void = () => undefined;
  server.systemStatus.mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    }),
  );
  return (value: unknown) => {
    resolve(value);
  };
}

describe('useSystemStatus', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('checks at once and shows the reply', async () => {
    server.systemStatus.mockResolvedValue(reply('t1'));
    const hook = await renderHook<boolean, ReturnType<typeof useSystemStatus>>(
      useSystemStatus,
      true,
    );
    await settle();
    expect(hook.result.current?.status).toEqual(reply('t1'));
    expect(hook.result.current?.loading).toBe(false);
  });

  it('never checks while disabled', async () => {
    await renderHook(useSystemStatus, false);
    await settle();
    expect(server.systemStatus).not.toHaveBeenCalled();
  });

  it('starts no check while one is running', async () => {
    const finish = pending();
    const hook = await renderHook<boolean, ReturnType<typeof useSystemStatus>>(
      useSystemStatus,
      true,
    );
    await settle(() => {
      hook.result.current?.checkNow();
      hook.result.current?.checkNow();
    });
    expect(server.systemStatus).toHaveBeenCalledOnce();
    expect(hook.result.current?.loading).toBe(true);
    await settle(() => {
      finish(reply('t1'));
    });
    expect(hook.result.current?.loading).toBe(false);
  });

  it('drops a reply that arrives once checks stopped', async () => {
    const finish = pending();
    const hook = await renderHook<boolean, ReturnType<typeof useSystemStatus>>(
      useSystemStatus,
      true,
    );
    await hook.rerender(false);
    await settle(() => {
      finish(reply('late'));
    });
    expect(hook.result.current?.status).toBeNull();
  });

  it('drops an error that arrives once checks stopped', async () => {
    let fail: (reason: unknown) => void = () => undefined;
    server.systemStatus.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    const hook = await renderHook<boolean, ReturnType<typeof useSystemStatus>>(
      useSystemStatus,
      true,
    );
    await hook.rerender(false);
    await settle(() => {
      fail(new Error('late'));
    });
    expect(hook.result.current?.error).toBeNull();
  });

  it('checks again on the refresh interval', async () => {
    vi.useFakeTimers({ toFake: ['setInterval'] });
    server.systemStatus.mockResolvedValue(reply('t'));
    await renderHook<boolean, ReturnType<typeof useSystemStatus>>(
      useSystemStatus,
      true,
    );
    await settle();
    await settle(() => {
      vi.advanceTimersByTime(SYSTEM_STATUS_REFRESH_MS);
    });
    expect(server.systemStatus).toHaveBeenCalledTimes(2);
  });

  it('shows the error of a failed check', async () => {
    server.systemStatus.mockRejectedValue(new Error('boom'));
    const hook = await renderHook<boolean, ReturnType<typeof useSystemStatus>>(
      useSystemStatus,
      true,
    );
    await settle();
    expect(hook.result.current?.error).toBeTruthy();
  });
});
