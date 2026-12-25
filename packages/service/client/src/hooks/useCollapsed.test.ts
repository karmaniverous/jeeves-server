import { expect, it } from 'vitest';

import { renderHook, settle } from '@/test/reactHarness';

import { useCollapsed } from './useCollapsed';

it('collapses and expands an entry, and expands several at once', async () => {
  const hook = await renderHook(useCollapsed, {});
  const change = async (
    run: (state: ReturnType<typeof useCollapsed>) => void,
  ) => {
    await settle(() => {
      run(hook.result.current!);
    });
    return [...hook.result.current!.collapsed];
  };
  expect(
    await change((s) => {
      s.toggleCollapse('a');
    }),
  ).toEqual(['a']);
  expect(
    await change((s) => {
      s.toggleCollapse('b');
    }),
  ).toEqual(['a', 'b']);
  expect(
    await change((s) => {
      s.toggleCollapse('a');
    }),
  ).toEqual(['b']);
  await change((s) => {
    s.toggleCollapse('c');
  });
  expect(
    await change((s) => {
      s.expand(['b', 'x']);
    }),
  ).toEqual(['c']);
  await hook.unmount();
});
