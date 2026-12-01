/**
 * A mounted folder listing page for browser tests (Decision 40): a 300 px scroll container holding a memory router at `/browse/r` with the {@link Folder} route and the {@link Probe}, plus the queries and actions the tests use (rows, headers, buttons, scrolling, navigating). The caller mocks `@/lib/server` and sets `server.browse` before mounting. Test-only.
 */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { Folder, Probe, seen } from './listingHarness';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** Wait for the browser's next frame. */
const nextFrame = () =>
  new Promise((resolve) => requestAnimationFrame(resolve));

/** A mounted listing page. */
export interface ListingPage {
  /** The scroll container. */
  scroller: HTMLDivElement;
  /** The table's body rows. */
  rows: () => Element[];
  /** The first row's text. */
  firstRow: () => string;
  /** The header cell whose title contains `label`. */
  header: (label: string) => HTMLTableCellElement;
  /** The button labelled `label`, if shown. */
  button: (label: string) => HTMLButtonElement | undefined;
  /** Click an element and let React settle. */
  click: (element: HTMLElement | null | undefined) => Promise<void>;
  /** Scroll the container to `top` and wait a frame. */
  scrollTo: (top: number) => Promise<void>;
  /** Navigate the router (a path, or a history step). */
  go: (to: string | number) => Promise<void>;
  /** Scroll to `top` and navigate to `to` in the same frame. */
  scrollAndLeave: (top: number, to: string) => Promise<void>;
  /** Unmount and remove the page. */
  unmount: () => void;
}

/**
 * Mount the listing page at `/browse/r`.
 *
 * @param isInsider - Whether the viewer is an insider (default: no).
 * @returns The page.
 */
export async function mountListing(isInsider = false): Promise<ListingPage> {
  const scroller = document.createElement('div');
  scroller.style.height = '300px';
  scroller.style.overflowY = 'auto';
  document.body.append(scroller);
  const mount = document.createElement('div');
  scroller.append(mount);
  const root = createRoot(mount);
  await act(async () => {
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: ['/browse/r'] },
        createElement(Probe),
        createElement(
          Routes,
          null,
          createElement(Route, {
            path: '/browse/*',
            element: createElement(Folder, { scroller, isInsider }),
          }),
        ),
      ),
    );
    await Promise.resolve();
  });
  const rows = () => [...scroller.querySelectorAll('tbody tr')];
  return {
    scroller,
    rows,
    firstRow: () => rows()[0]?.textContent ?? '',
    header: (label) =>
      [...scroller.querySelectorAll('th')].find((th) =>
        th.textContent.includes(label),
      ) as HTMLTableCellElement,
    button: (label) =>
      [...scroller.querySelectorAll('button')].find(
        (b) => b.textContent === label,
      ),
    click: (element) =>
      act(async () => {
        element?.click();
        await Promise.resolve();
      }),
    scrollTo: (top) =>
      act(async () => {
        scroller.scrollTop = top;
        scroller.dispatchEvent(new Event('scroll'));
        await nextFrame();
        await nextFrame();
      }),
    go: (to) =>
      act(async () => {
        if (typeof to === 'number') void seen.navigate?.(to);
        else void seen.navigate?.(to);
        await Promise.resolve();
      }),
    scrollAndLeave: (top, to) =>
      act(async () => {
        scroller.scrollTop = top;
        scroller.dispatchEvent(new Event('scroll'));
        void seen.navigate?.(to);
        await Promise.resolve();
      }),
    unmount: () => {
      act(() => {
        root.unmount();
      });
      scroller.remove();
    },
  };
}
