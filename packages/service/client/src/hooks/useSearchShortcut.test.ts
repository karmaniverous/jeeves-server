import { describe, expect, it, vi } from 'vitest';

import { renderHook } from '@/test/reactHarness';

import { useSearchShortcut } from './useSearchShortcut';

/** Press a key anywhere on the page. */
function press(init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { cancelable: true, ...init });
  window.dispatchEvent(event);
  return event;
}

describe('useSearchShortcut', () => {
  it('opens search on Ctrl+K and Cmd+K, in place of the browser', async () => {
    const open = vi.fn();
    const hook = await renderHook(() => {
      useSearchShortcut(true, open);
    }, undefined);
    expect(press({ key: 'k' }).defaultPrevented).toBe(false);
    press({ key: 'j', ctrlKey: true });
    expect(open).not.toHaveBeenCalled();
    expect(press({ key: 'k', ctrlKey: true }).defaultPrevented).toBe(true);
    press({ key: 'k', metaKey: true });
    expect(open).toHaveBeenCalledTimes(2);
    await hook.unmount();
    press({ key: 'k', ctrlKey: true });
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('does nothing where search is off', async () => {
    const open = vi.fn();
    const hook = await renderHook(() => {
      useSearchShortcut(false, open);
    }, undefined);
    press({ key: 'k', ctrlKey: true });
    expect(open).not.toHaveBeenCalled();
    await hook.unmount();
  });
});
