/**
 * A confirmation dialog's shared state: it opens for a target, refuses to close while its request runs, closes once the action succeeds and stays open when it fails, and a reopened dialog starts clean (no error from the last opening).
 */
import { describe, expect, it } from 'vitest';

import { renderHook, settle } from '@/test/reactHarness';

import { useConfirmDialog } from './useConfirmDialog';

const render = (busy = false) =>
  renderHook(({ busy: b }: { busy: boolean }) => useConfirmDialog<string>(b), {
    busy,
  });

describe('useConfirmDialog', () => {
  it('opens for a target and closes on Cancel while idle', async () => {
    const hook = await render();
    await settle(() => {
      hook.result.current!.open('g1');
    });
    expect(hook.result.current!.target).toBe('g1');
    await settle(() => {
      hook.result.current!.onOpenChange(false);
    });
    expect(hook.result.current!.target).toBeNull();
    await hook.unmount();
  });

  it('refuses to close while its request runs', async () => {
    const hook = await render();
    await settle(() => {
      hook.result.current!.open('g1');
    });
    await hook.rerender({ busy: true });
    await settle(() => {
      hook.result.current!.onOpenChange(false);
    });
    expect(hook.result.current!.target).toBe('g1');
    await hook.unmount();
  });

  it('ignores a request to open from the dialog itself', async () => {
    const hook = await render();
    await settle(() => {
      hook.result.current!.open('g1');
    });
    await settle(() => {
      hook.result.current!.onOpenChange(true);
    });
    expect(hook.result.current!.target).toBe('g1');
    await hook.unmount();
  });

  it('closes once the action succeeds, and the next opening starts clean', async () => {
    const hook = await render();
    await settle(() => {
      hook.result.current!.open('g1');
    });
    await settle(
      () => void hook.result.current!.confirm(() => Promise.resolve(true)),
    );
    expect(hook.result.current!.target).toBeNull();
    await settle(() => {
      hook.result.current!.open('g2');
    });
    expect(hook.result.current).toMatchObject({ target: 'g2', tried: false });
    await hook.unmount();
  });

  it('stays open as tried when the action fails, and a reopening starts clean', async () => {
    const hook = await render();
    await settle(() => {
      hook.result.current!.open('g1');
    });
    expect(hook.result.current!.tried).toBe(false);
    await settle(
      () => void hook.result.current!.confirm(() => Promise.resolve(false)),
    );
    expect(hook.result.current).toMatchObject({ target: 'g1', tried: true });
    await settle(() => {
      hook.result.current!.onOpenChange(false);
    });
    await settle(() => {
      hook.result.current!.open('g2');
    });
    expect(hook.result.current).toMatchObject({ target: 'g2', tried: false });
    await hook.unmount();
  });
});
