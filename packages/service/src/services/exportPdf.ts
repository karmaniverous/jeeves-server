/**
 * PDF export: loads the rendered page in Chrome, applies the print CSS and
 * the document's print style, and prints it. A named style can read the
 * document's front matter, title and whether it is one page (#418) from the
 * page's root element.
 *
 * @packageDocumentation
 */

import { PDFDocument } from '@cantoo/pdf-lib';
import type { Page } from 'puppeteer-core';

import { DEFAULT_PDF_OPTIONS, type ResolvedPrintStyle } from './printStyles.js';
import { cssString, frontMatterValues, printTitles } from './printStyleVars.js';
import {
  addPrintStyles,
  assertRenderReady,
  launchBrowser,
  setupAuthInterception,
  waitForSpaContent,
} from './puppeteer.js';
import type { RenderPolicy } from './renderPolicy.js';

/** What a PDF export needs. */
export interface PdfExportOptions {
  /** The page to print. */
  url: string;
  /** The document's file name. */
  fileName: string;
  /** Internal auth key appended to `/api/raw/` sub-resource requests. */
  authKey?: string;
  /** The render policy of the page's diagrams (unrestricted without one). */
  renderPolicy?: RenderPolicy;
  /** The print style (default styling without one). */
  printStyle?: Pick<ResolvedPrintStyle, 'css' | 'pdf'>;
  /** The document's parsed front matter, which a named style can read. */
  frontMatter?: Record<string, unknown> | null;
}

/** What is put on the page's root element. */
interface RootValues {
  /** CSS custom properties, by full name. */
  properties: Record<string, string>;
  attributes?: Record<string, string>;
  className?: string;
  /** The page's title, which Chrome writes as the PDF's Title. */
  title?: string;
}

/**
 * For named styles: the web page is at least a screen high (its `main`'s
 * container) and leaves space under the document, which prints as a blank
 * last page that `counter(pages)` counts (#401).
 */
const NO_BLANK_PAGE_CSS = `
  :has(main) { min-height: 0 !important; }
  main { padding-bottom: 0 !important; }
`;

/** Put values on the page's root element (runs in the page). */
function setRootValues(values: RootValues): void {
  const root = document.documentElement;
  for (const [name, value] of Object.entries(values.properties))
    root.style.setProperty(name, value);
  for (const [name, value] of Object.entries(values.attributes ?? {}))
    root.setAttribute(name, value);
  if (values.className !== undefined) root.classList.add(values.className);
  if (values.title !== undefined) document.title = values.title;
}

/** The text of the document's first H1 on one line, without its anchor (runs in the page). */
function firstHeadingText(): string | null {
  const heading = document.querySelector('article.prose h1');
  if (!heading) return null;
  const copy = heading.cloneNode(true) as Element;
  copy.querySelectorAll('a.anchor').forEach((anchor) => {
    anchor.remove();
  });
  copy.querySelectorAll('br').forEach((br) => {
    br.replaceWith(' ');
  });
  return copy.textContent;
}

/** Give a named style's CSS the document's front matter and titles. */
async function exposeDocument(
  page: Page,
  { frontMatter = null, fileName }: PdfExportOptions,
): Promise<void> {
  const heading = await page.evaluate(firstHeadingText);
  const titles = printTitles(frontMatter, heading, fileName);
  const values = frontMatterValues(frontMatter);
  await page.evaluate(setRootValues, {
    properties: {
      ...Object.fromEntries(
        values.map(({ name, text }) => [`--fm-${name}`, cssString(text)]),
      ),
      '--jeeves-title': cssString(titles.document),
      '--jeeves-header-title': cssString(titles.header),
    },
    attributes: Object.fromEntries(
      values.map(({ name, text }) => [`data-fm-${name}`, text]),
    ),
    title: titles.document,
  });
}

/** Whether a PDF is one page; `false`, and a log line, when it can't be read. */
async function isSinglePage(pdf: Uint8Array): Promise<boolean> {
  try {
    const document = await PDFDocument.load(pdf);
    return document.getPageCount() === 1;
  } catch (err) {
    console.error(`PDF pages not counted: ${String(err)}`);
    return false;
  }
}

/** Print a page with a named style, again when it is one page. */
async function printNamedStyle(
  page: Page,
  options: PdfExportOptions,
  style: Pick<ResolvedPrintStyle, 'css' | 'pdf'> & { css: string },
): Promise<Uint8Array> {
  // The style comes after the default print CSS (Decision 9).
  await page.addStyleTag({ content: NO_BLANK_PAGE_CSS });
  await page.addStyleTag({ content: style.css });
  await exposeDocument(page, options);
  const pdf = await page.pdf(style.pdf);
  if (!(await isSinglePage(pdf))) return pdf;

  await page.evaluate(setRootValues, {
    properties: { '--jeeves-single-page': '1', '--jeeves-page-label': '""' },
    className: 'jeeves-single-page',
  });
  return page.pdf(style.pdf);
}

/**
 * Export a page as PDF.
 *
 * @param options - See {@link PdfExportOptions}.
 * @returns The PDF.
 */
export async function exportPDF(options: PdfExportOptions): Promise<Buffer> {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    if (options.authKey) {
      await setupAuthInterception(
        page,
        options.authKey,
        options.url,
        options.renderPolicy,
      );
    }
    await page.goto(options.url, { waitUntil: 'networkidle0' });
    await assertRenderReady(page);
    await waitForSpaContent(page);
    await addPrintStyles(page);
    const style = options.printStyle;
    const css = style?.css;
    const pdf =
      style === undefined || css === undefined
        ? await page.pdf(style?.pdf ?? DEFAULT_PDF_OPTIONS)
        : await printNamedStyle(page, options, { ...style, css });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
