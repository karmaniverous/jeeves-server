/**
 * The pictures of a DOCX export. The converter is given every picture as a data URL, made from what the page itself loaded, and never an address: it would fetch one without the caller's rights, or any. So a DOCX shows exactly the pictures the page shows, and one the page was refused (Decision 231) is left out. Drives the page it is given.
 *
 * @packageDocumentation
 */

import type { HTTPResponse, Page } from 'puppeteer-core';

import { imageTypeOf } from '../util/imageType.js';
import { jpegOrientation } from '../util/jpegOrientation.js';

/** A picture as the page loaded it. */
interface LoadedImage {
  /** Its bytes. */
  bytes: Buffer;
  /** The media type it was sent with. */
  contentType: string;
}

/** The pictures a page loaded, by the address it asked for (`data:` ones too). */
export type LoadedImages = ReadonlyMap<string, Promise<LoadedImage | null>>;

/** A picture for the page to put in place of its address. */
interface EmbeddedImage {
  /** The picture as a data URL. */
  dataUrl: string;
  /** The type to redraw it as, when Word can't show it as it is. */
  redrawAs?: 'image/png' | 'image/jpeg';
}

/** An address without its fragment: the browser asks for `a.png` once, however many fragments the document gives it. */
const withoutHash = (url: string) => url.replace(/#.*$/s, '');

/** Read a response, or `null` when its body can't be had. */
async function readImage(response: HTTPResponse): Promise<LoadedImage | null> {
  try {
    return {
      bytes: Buffer.from(await response.buffer()),
      contentType: response.headers()['content-type'] ?? '',
    };
  } catch {
    return null;
  }
}

/**
 * Keep every picture the page loads from now on.
 *
 * Must be called **before** `page.goto()`.
 *
 * @param page - The page.
 * @returns The pictures, filled in as they load.
 */
export function collectImages(page: Page): LoadedImages {
  const images = new Map<string, Promise<LoadedImage | null>>();
  page.on('response', (response) => {
    const request = response.request();
    if (request.resourceType() !== 'image' || !response.ok()) return;
    // The document names the first address of a redirected picture.
    const asked = request.redirectChain().at(0) ?? request;
    images.set(withoutHash(asked.url()), readImage(response));
  });
  return images;
}

/** Ready a picture for Word: PNG, JPEG, GIF and SVG as they are, others redrawn. */
function toEmbedded({ bytes, contentType }: LoadedImage): EmbeddedImage {
  const sniffed = imageTypeOf(bytes);
  const type = sniffed ?? contentType.split(';')[0].trim().toLowerCase();
  const dataUrl = `data:${type};base64,${bytes.toString('base64')}`;
  if (type === 'image/jpeg')
    // Word ignores the orientation a camera stores.
    return jpegOrientation(bytes) === 1
      ? { dataUrl }
      : { dataUrl, redrawAs: 'image/jpeg' };
  return ['image/png', 'image/gif', 'image/svg+xml'].includes(type)
    ? { dataUrl }
    : { dataUrl, redrawAs: 'image/png' };
}

/**
 * Turn the document's pictures into data URLs that carry their full size as
 * `width` and `height`. A picture the page doesn't show gives way to its
 * alternative text.
 *
 * @param page - The rendered page.
 * @param images - What {@link collectImages} kept of it.
 */
export async function embedImages(
  page: Page,
  images: LoadedImages,
): Promise<void> {
  const sources = await page.$$eval('article.prose img, .content img', (els) =>
    els.map((el) => el.src),
  );
  const embedded: Record<string, EmbeddedImage> = {};
  for (const src of new Set(sources)) {
    const image = await images.get(withoutHash(src));
    if (image) embedded[src] = toEmbedded(image);
  }

  // Runs in the page.
  await page.$$eval(
    'article.prose img, .content img',
    async (els, bySrc) => {
      const redraw = async (dataUrl: string, type: string) => {
        // Drawn from the data URL: a picture of another site, drawn from its
        // address, could not be read back.
        const copy = new Image();
        copy.src = dataUrl;
        await copy.decode();
        const canvas = document.createElement('canvas');
        canvas.width = copy.naturalWidth;
        canvas.height = copy.naturalHeight;
        canvas.getContext('2d')?.drawImage(copy, 0, 0);
        return canvas.toDataURL(type, 0.92);
      };
      for (const el of els) {
        const { naturalWidth: width, naturalHeight: height } = el;
        const image = Object.hasOwn(bySrc, el.src) ? bySrc[el.src] : undefined;
        if (!image || width === 0 || height === 0) {
          el.replaceWith(el.alt);
          continue;
        }
        el.src = image.redrawAs
          ? // As it is, if it is too damaged to redraw.
            await redraw(image.dataUrl, image.redrawAs).catch(
              () => image.dataUrl,
            )
          : image.dataUrl;
        el.setAttribute('width', String(width));
        el.setAttribute('height', String(height));
      }
    },
    embedded,
  );
}
