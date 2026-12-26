/**
 * Pictures for tests of exports, drawn by a real browser. Starts Chromium.
 *
 * @packageDocumentation
 */

import { chromium } from 'playwright';

/** A picture made larger: every reader ignores bytes past its end. */
export const padded = (picture: Buffer, by: number) =>
  Buffer.concat([picture, Buffer.alloc(by, 'x')]);

/** A BMP of two pixels side by side: a format told only by its bytes. */
export const BMP = Buffer.from(
  'Qk0+AAAAAAAAADYAAAAoAAAAAgAAAAEAAAABABgAAAAAAAgAAAAAAAAAAAAAAAAAAAAAAAAAAAD//wAAAAA=',
  'base64',
);

/** Pictures of 40 by 20 pixels (red on the left), drawn by the browser. */
export async function drawPictures(): Promise<Record<string, Buffer>> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const urls = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 40;
      canvas.height = 20;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.fillStyle = 'blue';
      context.fillRect(0, 0, 40, 20);
      context.fillStyle = 'red';
      context.fillRect(0, 0, 20, 20);
      return ['png', 'jpeg', 'webp'].map((t) => [
        t,
        canvas.toDataURL(`image/${t}`),
      ]);
    });
    return Object.fromEntries(
      urls.map(([t, url]) => [t, Buffer.from(url.split(',')[1], 'base64')]),
    );
  } finally {
    await browser.close();
  }
}
