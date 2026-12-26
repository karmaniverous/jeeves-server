/**
 * The limit on how much room a DOCX export's pictures take up, in a real Chrome (see `testing/chromium.ts`). What a whole export holds is in `exportDocx.chrome.test.ts`.
 *
 * @packageDocumentation
 */
import { chromium } from 'playwright';
import { describe, expect, it, vi } from 'vitest';

import { noBrowser } from '../testing/chromium.js';
import { drawPictures } from '../testing/pictures.js';

vi.mock('../config/index.js', () => ({
  getConfig: () => ({ chromePath: chromium.executablePath() }),
}));

const { collectImages, placeImages, takeImages } =
  await import('./docxImages.js');
const { launchBrowser } = await import('./puppeteer.js');

// No Chromium installed (see noBrowser).
describe.skipIf(noBrowser)('takeImages, in Chrome', () => {
  it('lets a picture that no longer fits give way to its text, counting each time one is shown', async () => {
    const { png, jpeg } = await drawPictures();
    const url = (type: string, bytes: Buffer) =>
      `data:image/${type};base64,${bytes.toString('base64')}`;
    const [first, second] = [url('png', png), url('jpeg', jpeg)];
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage();
      const images = collectImages(page);
      await page.setContent(
        `<article class="prose"><img src="${first}" alt="one"><img src="${second}" alt="two"><img src="${first}" alt="three"></article>`,
      );
      const placed = await takeImages(
        page,
        images,
        first.length + second.length,
      );
      const html = await page.$eval('article', (el) => el.innerHTML);
      const size = 'width="40" height="20"';
      expect(placeImages(html, placed)).toBe(
        `<img src="${first}" alt="one" ${size}><img src="${second}" alt="two" ${size}>three`,
      );
    } finally {
      await browser.close();
    }
  }, 60_000);
});
