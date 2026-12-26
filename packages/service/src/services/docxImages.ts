/**
 * The pictures of a DOCX export. The converter is given every picture as a data URL, made from what the page itself loaded, and never an address: it would fetch one without the caller's rights, or any. So a DOCX shows exactly the pictures the page shows, and one the page was refused (Decision 231) is left out. Drives the page it is given.
 *
 * @packageDocumentation
 */

import { randomUUID } from 'node:crypto';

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

/** A picture for the converter. */
interface ReadyImage {
  /** The picture as a data URL. */
  dataUrl: string;
  /** How to redraw it, when Word can't show it as it is. */
  redraw?: { type: 'image/png' | 'image/jpeg'; scale: number };
}

/** The pictures of a document, by the placeholder its page holds for each. */
export type PlacedImages = ReadonlyMap<string, string>;

/**
 * How much of the HTML the pictures may take up, in characters: about 300 MB
 * of pictures. A string holds little more than 500 million.
 */
const MAX_PICTURES_LENGTH = 400_000_000;

/** Longest side of a redrawn picture, in pixels: 600 dpi across a page. */
const MAX_REDRAWN_PX = 4096;

/** The document's pictures. */
const IMAGES = 'article.prose img, .content img';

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

/** Ready a picture for Word: PNG, JPEG and GIF as they are, others redrawn. */
function readyImage({ bytes, contentType }: LoadedImage): ReadyImage {
  // Never the text another site sent as the type: it would end up in the
  // HTML. The browser tells every format but SVG by its bytes.
  const type =
    imageTypeOf(bytes) ??
    (/^image\/svg\+xml\b/i.test(contentType) ? 'image/svg+xml' : 'image/png');
  const dataUrl = `data:${type};base64,${bytes.toString('base64')}`;
  if (type === 'image/jpeg')
    // Word ignores the orientation a camera stores.
    return jpegOrientation(bytes) === 1
      ? { dataUrl }
      : { dataUrl, redraw: { type, scale: 1 } };
  if (imageTypeOf(bytes) === 'image/png' || type === 'image/gif')
    return { dataUrl };
  // A drawing has no pixels of its own: twice its size keeps it sharp.
  const scale = type === 'image/svg+xml' ? 2 : 1;
  return { dataUrl, redraw: { type: 'image/png', scale } };
}

/**
 * Redraw a picture in the page. It is drawn from its data URL: a picture of
 * another site, drawn from its address, could not be read back.
 *
 * @returns Its data URL, or `null` when it can't be redrawn.
 */
async function redrawn(
  page: Page,
  { dataUrl, redraw }: ReadyImage,
  size: { width: number; height: number },
): Promise<string | null> {
  if (!redraw) return dataUrl;
  const scale = Math.min(
    redraw.scale,
    MAX_REDRAWN_PX / Math.max(size.width, size.height),
  );
  try {
    // Runs in the page.
    return await page.evaluate(
      async (src, type, width, height) => {
        const copy = new Image();
        copy.src = src;
        await copy.decode();
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d')?.drawImage(copy, 0, 0, width, height);
        return canvas.toDataURL(type, 0.92);
      },
      dataUrl,
      redraw.type,
      Math.max(1, Math.round(size.width * scale)),
      Math.max(1, Math.round(size.height * scale)),
    );
  } catch {
    // One picture is no reason to lose the document.
    return null;
  }
}

/**
 * Put a placeholder for the address of each of the document's pictures, with
 * its full size as `width` and `height`. A picture the page doesn't show
 * gives way to its alternative text.
 *
 * The pictures themselves stay out of the page: together they can be more
 * than Chrome takes in one message. {@link placeImages} puts them in the
 * HTML that comes out of it. One that no longer fits there gives way to its
 * alternative text too.
 *
 * @param page - The rendered page.
 * @param images - What {@link collectImages} kept of it.
 * @param maxLength - The most the pictures may take up, in characters.
 * @returns The pictures, by placeholder.
 */
export async function takeImages(
  page: Page,
  images: LoadedImages,
  maxLength = MAX_PICTURES_LENGTH,
): Promise<PlacedImages> {
  const shown = await page.$$eval(IMAGES, (els) =>
    els.map((el) => ({
      src: el.src,
      width: el.naturalWidth,
      height: el.naturalHeight,
    })),
  );
  // No text of the document can be a placeholder by chance or design.
  const prefix = `docx-image:${randomUUID()}:`;
  /** The placeholder of each address, or `null` for one not to be had. */
  const placeholders = new Map<string, string | null>();
  const placed = new Map<string, string>();
  const place = async (
    src: string,
    size: { width: number; height: number },
  ) => {
    const image = await images.get(withoutHash(src));
    if (!image || size.width === 0 || size.height === 0) return null;
    const dataUrl = await redrawn(page, readyImage(image), size);
    if (dataUrl === null) return null;
    const placeholder = `${prefix}${String(placed.size)}:`;
    placed.set(placeholder, dataUrl);
    return placeholder;
  };

  let length = 0;
  const sources: {
    placeholder: string | null;
    width: number;
    height: number;
  }[] = [];
  for (const { src, ...size } of shown) {
    if (!placeholders.has(src)) placeholders.set(src, await place(src, size));
    let placeholder = placeholders.get(src) ?? null;
    // A picture shown again takes up its length again.
    const more = placed.get(placeholder ?? '')?.length ?? 0;
    if (length + more > maxLength) placeholder = null;
    else length += more;
    sources.push({ placeholder, ...size });
  }

  // Runs in the page.
  await page.$$eval(
    IMAGES,
    (els, bySource) => {
      els.forEach((el, i) => {
        const source = bySource[i];
        if (source.placeholder === null) {
          el.replaceWith(el.alt);
          return;
        }
        el.setAttribute('width', String(source.width));
        el.setAttribute('height', String(source.height));
        el.src = source.placeholder;
      });
    },
    sources,
  );
  return placed;
}

/**
 * Put the pictures in the page's HTML.
 *
 * @param html - HTML with placeholders.
 * @param placed - What {@link takeImages} returned.
 * @returns The HTML with a data URL for each.
 */
export function placeImages(html: string, placed: PlacedImages): string {
  return html.replace(
    /docx-image:[\da-f-]+:\d+:/g,
    (placeholder) => placed.get(placeholder) ?? placeholder,
  );
}
