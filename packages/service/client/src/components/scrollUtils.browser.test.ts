/**
 * Scrolling to a heading in real Chromium: it lands on the heading when what is above grows on the way, follows a heading that a new render replaced, stops when the heading is gone, and does nothing when it is already there.
 */
import { afterEach, beforeEach, expect, it } from 'vitest';

import { waitFor } from '@/test/waitFor';

import { scrollToIdInContainer } from './scrollUtils';

let container: HTMLElement;

/** Fill the container: a block of this height, then the heading, then room below. */
const render = (above: number) => {
  container.innerHTML = `<div style="height:${String(above)}px"></div><h2 id="there" style="margin:0">There</h2><div style="height:2000px"></div>`;
};

/** Scroll to the heading, and make a change at the scroll's first step. */
const scrollWith = (change: () => void) =>
  new Promise<void>((resolve) => {
    container.addEventListener(
      'scroll',
      () => {
        change();
        resolve();
      },
      { once: true },
    );
    scrollToIdInContainer(container, 'there');
  });

/** Longer than a scroll takes. */
const afterScroll = () => new Promise((resolve) => setTimeout(resolve, 700));

beforeEach(() => {
  container = document.createElement('div');
  container.style.cssText = 'height:300px;overflow-y:auto';
  document.body.append(container);
  render(3000);
});

afterEach(() => {
  container.remove();
});

it.each([
  [
    'when what is above it grows on the way',
    () => {
      (container.firstElementChild as HTMLElement).style.height = '3100px';
    },
  ],
  [
    'when a new render replaces it on the way',
    () => {
      render(3100);
    },
  ],
])('lands on the heading %s', async (_, change) => {
  await scrollWith(change);
  await waitFor(() => {
    expect(container.scrollTop).toBe(3084);
  });
});

it('stops where it is when the heading is gone', async () => {
  await scrollWith(() => {
    document.getElementById('there')!.remove();
  });
  const at = container.scrollTop;
  await afterScroll();
  expect(container.scrollTop).toBe(at);
  expect(at).toBeLessThan(2984);
});

it('leaves the reader’s own scrolling alone when the heading is already there', async () => {
  container.scrollTop = 2984;
  scrollToIdInContainer(container, 'there');
  container.scrollTop = 3284;
  await afterScroll();
  expect(container.scrollTop).toBe(3284);
});
