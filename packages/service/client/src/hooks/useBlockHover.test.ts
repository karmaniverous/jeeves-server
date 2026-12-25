import { useLayoutEffect } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';

import { renderHook, settle } from '@/test/reactHarness';

import { useBlockHover } from './useBlockHover';

/** Past the hover debounce. */
const DEBOUNCE = 250;

interface Props {
  html: string;
  disabled: boolean;
}

describe('useBlockHover', () => {
  let container: HTMLElement;
  const useProbe = ({ html, disabled }: Props) =>
    useBlockHover({ current: container }, html, disabled);

  beforeEach(() => {
    container = document.createElement('div');
    container.innerHTML =
      '<p data-source-start="1" data-source-end="1"><em>x</em></p><span>plain</span>';
    document.body.append(container);
  });

  const over = (el: Element) =>
    el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  const out = (el: Element, relatedTarget: Element | null) =>
    el.dispatchEvent(
      new MouseEvent('mouseout', { bubbles: true, relatedTarget }),
    );

  it('hovers the mapped block under the pointer after the debounce, with its rectangle', async () => {
    const hook = await renderHook(useProbe, { html: 'a', disabled: false });
    const p = container.querySelector('p')!;
    await settle(() => over(container.querySelector('em')!));
    expect(hook.result.current?.hoveredEl).toBeNull();
    await settle(undefined, DEBOUNCE);
    expect(hook.result.current?.hoveredEl).toBe(p);
    expect(hook.result.current?.hoverRect).toMatchObject({ width: 12 });
    await hook.unmount();
  });

  it('clears on leaving the container or moving onto unmapped content, not onto the controls', async () => {
    const hook = await renderHook(useProbe, { html: 'a', disabled: false });
    const p = container.querySelector('p')!;
    const controls = document.createElement('div');
    container.append(controls);
    hook.result.current!.controlsRef.current = controls;
    await settle(() => over(p), DEBOUNCE);

    await settle(() => out(p, controls), DEBOUNCE);
    expect(hook.result.current?.hoveredEl).toBe(p);

    await settle(() => out(p, container.querySelector('span')), DEBOUNCE);
    expect(hook.result.current?.hoveredEl).toBeNull();

    await settle(() => over(p), DEBOUNCE);
    await settle(() => out(p, document.body), DEBOUNCE);
    expect(hook.result.current?.hoveredEl).toBeNull();

    await settle(() => over(p), DEBOUNCE);
    await settle(() => out(p, null), DEBOUNCE);
    expect(hook.result.current?.hoverRect).toBeNull();
    await hook.unmount();
  });

  it('clears when the HTML changes, and on clearHover', async () => {
    const hook = await renderHook(useProbe, { html: 'a', disabled: false });
    const p = container.querySelector('p')!;
    await settle(() => over(p), DEBOUNCE);
    await hook.rerender({ html: 'b', disabled: false });
    expect(hook.result.current?.hoveredEl).toBeNull();

    await settle(() => over(p), DEBOUNCE);
    await settle(() => {
      hook.result.current!.clearHover();
    });
    expect(hook.result.current?.hoveredEl).toBeNull();
    await hook.unmount();
  });

  it('moves the rectangle with a table cell as the table scrolls, not with other scrolling content', async () => {
    container.innerHTML =
      '<div class="table-scroll"><table data-source-start="1"><tr><td>x</td></tr></table></div><pre>code</pre>';
    const cell = container.querySelector('td')!;
    const place = (el: Element, left: number) => {
      el.getBoundingClientRect = () => new DOMRect(left, 0, 50, 10);
    };
    place(container.querySelector('.table-scroll')!, 0);
    place(cell, 20);
    const hook = await renderHook(useProbe, { html: 'a', disabled: false });
    await settle(() => over(cell), DEBOUNCE);
    const left = () => hook.result.current?.hoverRect?.left;
    expect(left()).toBe(14);
    place(cell, 5);
    const scroll = (selector: string) =>
      settle(() =>
        container.querySelector(selector)!.dispatchEvent(new Event('scroll')),
      );
    await scroll('pre');
    expect(left()).toBe(14);
    await scroll('.table-scroll');
    expect(left()).toBe(-1);
    await hook.unmount();
  });

  it('follows a scroll that comes as soon as the controls show', async () => {
    container.innerHTML =
      '<div class="table-scroll"><table data-source-start="1"><tr><td>x</td></tr></table></div>';
    const cell = container.querySelector('td')!;
    const scroller = container.querySelector('.table-scroll')!;
    let left = 20;
    cell.getBoundingClientRect = () => new DOMRect(left, 0, 50, 10);
    scroller.getBoundingClientRect = () => new DOMRect(0, 0, 50, 10);
    const ref = { current: container };
    const hook = await renderHook(() => {
      const hover = useBlockHover(ref, 'a', false);
      const { hoveredEl } = hover;
      // On screen, and nothing deferred has run yet.
      useLayoutEffect(() => {
        if (!hoveredEl) return;
        left = 5;
        scroller.dispatchEvent(new Event('scroll'));
      }, [hoveredEl]);
      return hover;
    }, {});
    await settle(() => over(cell), DEBOUNCE);
    expect(hook.result.current?.hoverRect?.left).toBe(-1);
    await hook.unmount();
  });

  it('tracks nothing when disabled', async () => {
    const hook = await renderHook(useProbe, { html: 'a', disabled: true });
    await settle(() => over(container.querySelector('p')!), DEBOUNCE);
    expect(hook.result.current?.hoveredEl).toBeNull();
    await hook.unmount();
  });
});
