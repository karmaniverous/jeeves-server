/**
 * Puppeteer browser management and page preparation utilities.
 * Shared by PDF and DOCX export paths.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import type { Browser, Page } from 'puppeteer-core';
import puppeteer from 'puppeteer-core';

import { ChromeUnavailable } from '../api/errors.js';
import { getConfig } from '../config/index.js';
import {
  RENDER_STATE,
  RENDER_STATE_ATTR,
  type RenderState,
} from '../util/renderState.js';
import { type RenderPolicy, RESTRICTED_RENDER_HEADER } from './renderPolicy.js';

/** Budget for each wait while a render page settles. */
export const RENDER_TIMEOUT_MS = 15_000;

/**
 * Thrown when the render page did not reach `data-render-state="ready"`
 * (sign-in page, SPA error, or timeout). The output must not be cached.
 */
export class RenderFailedError extends Error {
  constructor(
    /** The state the page reported, or `timeout` when it reported none. */
    readonly renderState: RenderState | 'timeout',
  ) {
    super(`Render did not complete (render state: ${renderState})`);
    this.name = 'RenderFailedError';
  }
}

/**
 * Wait for the page to set `data-render-state` on its document root and
 * throw {@link RenderFailedError} unless it is `ready`.
 */
export async function assertRenderReady(page: Page): Promise<void> {
  let state: string | null;
  try {
    await page.waitForSelector(`html[${RENDER_STATE_ATTR}]`, {
      timeout: RENDER_TIMEOUT_MS,
    });
    // Runs in the page: the attribute name is passed in, not closed over.
    state = await page.evaluate(
      (attr) => document.documentElement.getAttribute(attr),
      RENDER_STATE_ATTR,
    );
  } catch {
    throw new RenderFailedError('timeout');
  }
  if (state === RENDER_STATE.ready) return;
  throw new RenderFailedError(
    state === RENDER_STATE.authRequired
      ? RENDER_STATE.authRequired
      : RENDER_STATE.error,
  );
}

/**
 * The configured Chrome executable.
 *
 * @returns `chromePath`.
 * @throws `SERVER_CHROME_UNAVAILABLE` (503) when it is unset or missing.
 */
export function requireChrome(): string {
  const { chromePath } = getConfig();
  if (!chromePath || !fs.existsSync(chromePath)) throw new ChromeUnavailable();
  return chromePath;
}

/**
 * Launch Puppeteer browser with configured Chrome path.
 *
 * @throws `SERVER_CHROME_UNAVAILABLE` (503) when Chrome is missing or does
 *   not start (the launch error is its `cause`, logged, never sent).
 */
export async function launchBrowser(): Promise<Browser> {
  const executablePath = requireChrome();
  try {
    return await puppeteer.launch({
      executablePath,
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
  } catch (cause) {
    throw Object.assign(new ChromeUnavailable(), { cause });
  }
}

/** Print CSS — hides chrome, normalizes layout for clean export. */
const PRINT_CSS = `
  /* Hide chrome — works for both legacy server-rendered and SPA */
  .header, .header-actions, .panzoom-container, .panzoom-hint,
  header, nav, .toc-sidebar, [class*="sticky"], [class*="fixed"] { display: none !important; }
  .toc { position: static !important; height: auto !important; page-break-after: always; }
  .toc-spacer { display: none !important; }
  .layout { display: block !important; }
  body { background: #fff !important; font-size: 10pt !important; line-height: 1.5 !important; color: #000 !important; }
  /* SPA layout: remove scroll containers so body grows to full content height */
  html, body, #root { height: auto !important; overflow: visible !important; }
  main, [class*="overflow-y"] { overflow: visible !important; height: auto !important; }
  /* SPA article.prose */
  article.prose { max-width: none !important; border: none !important; padding: 0 !important; }
  .content, article.prose { font-size: 10pt !important; }
  /* Hide tab bar and other SPA controls */
  [role="tablist"], button { display: none !important; }
  main { padding-top: 0 !important; }
  /* Inline SVG Panzoom & Embedded Diagrams: strip container chrome, show SVGs cleanly */
  .inline-svg-panzoom, .embedded-diagram-panzoom, .embedded-diagram-rendered { 
    position: static !important; 
    background: white !important; 
    border: none !important; 
    overflow: visible !important;
    cursor: default !important;
    padding: 0 !important;
    margin: 1em 0 !important;
  }
  .inline-svg-panzoom button, .embedded-diagram-panzoom button { display: none !important; }
  .inline-svg-panzoom .text-xs, .embedded-diagram-panzoom .text-xs { display: none !important; }
  .inline-svg-panzoom svg, .embedded-diagram-panzoom svg, .embedded-diagram-rendered svg {
    max-width: 190mm !important;
    max-height: 250mm !important;
    width: auto !important;
    height: auto !important;
    display: block !important;
    page-break-inside: avoid !important;
  }
  h1 { font-size: 18pt !important; }
  h2 { font-size: 14pt !important; }
  h3 { font-size: 12pt !important; }
  h4, h5, h6 { font-size: 10pt !important; }
  code { font-size: 9pt !important; }
  pre { font-size: 8pt !important; background: #f5f5f5 !important; border: 1px solid #e0e0e0 !important; border-radius: 4px !important; padding: 8px !important; overflow-wrap: break-word !important; white-space: pre-wrap !important; }
  pre code { font-size: 8pt !important; }
  table { font-size: 10pt !important; }
  a.anchor { display: none !important; }
  img, svg, .svg-container, .zoomable-svg { 
    max-width: 190mm !important; 
    max-height: 250mm !important; 
    width: auto !important; 
    height: auto !important;
    display: block !important;
    page-break-inside: avoid !important; 
  }
  img { object-fit: contain !important; }
`;

/**
 * Intercept the page's requests to its own origin: those matching `/api/raw/`
 * get the auth key, and under a restricted policy every one says so
 * ({@link RESTRICTED_RENDER_HEADER}).
 *
 * Must be called **before** `page.goto()` so the interception is active
 * when the browser fetches sub-resources (images, etc.).
 */
export async function setupAuthInterception(
  page: Page,
  authKey: string,
  baseUrl: string,
  policy: RenderPolicy = 'unrestricted',
): Promise<void> {
  const allowedOrigin = new URL(baseUrl).origin;
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    try {
      const url = new URL(req.url());
      if (url.origin !== allowedOrigin) {
        void req.continue();
        return;
      }
      const raw = url.pathname.startsWith('/api/raw/');
      if (raw) url.searchParams.set('k', authKey);
      void req.continue({
        ...(raw ? { url: url.toString() } : {}),
        ...(policy === 'restricted'
          ? { headers: { ...req.headers(), [RESTRICTED_RENDER_HEADER]: '1' } }
          : {}),
      });
    } catch {
      void req.continue();
    }
  });
}

/**
 * Add print styles to a Puppeteer page.
 */
export async function addPrintStyles(page: Page): Promise<void> {
  await page.addStyleTag({ content: PRINT_CSS });
}

/**
 * Wait for SPA content to fully render, including async SVG fetches.
 */
export async function waitForSpaContent(page: Page): Promise<void> {
  await page
    .waitForSelector('article.prose', { timeout: RENDER_TIMEOUT_MS })
    .catch(() => undefined);
  await page
    .waitForFunction(
      () => {
        const containers = document.querySelectorAll('.inline-svg-panzoom');
        if (containers.length === 0) return true;
        return Array.from(containers).every(
          (c) => !c.textContent.includes('Loading SVG'),
        );
      },
      { timeout: RENDER_TIMEOUT_MS },
    )
    .catch(() => undefined);
  // Wait for CM6 code blocks to mount
  await page
    .waitForFunction(
      () => {
        const article = document.querySelector('article.prose');
        if (!article) return true;
        // If there are no code blocks, or CM6 has signaled ready
        const codeBlocks = article.querySelectorAll('.cm6-embedded-code');
        if (codeBlocks.length === 0) return true;
        return article.getAttribute('data-cm6-ready') === 'true';
      },
      { timeout: RENDER_TIMEOUT_MS },
    )
    .catch(() => undefined);
  await new Promise((r) => setTimeout(r, 1000));
}

/** SVG container selectors used across export paths. */
export const SVG_CONTAINER_SELECTORS =
  '.svg-container, .zoomable-svg, .inline-svg-panzoom, .embedded-diagram-panzoom, .embedded-diagram-rendered';

/**
 * Capture each SVG in a page as a high-quality PNG screenshot.
 * Returns array of \{ index, dataUrl, width, height \}.
 */
export async function captureSvgsAsPng(
  browser: Browser,
  page: Page,
): Promise<
  { index: number; dataUrl: string; width: number; height: number }[]
> {
  const svgContents = await page.evaluate((selectors: string) => {
    const containers = document.querySelectorAll(selectors);
    return Array.from(containers).map((container, i) => {
      const svg = container.querySelector('svg');
      return { index: i, svgHtml: svg ? svg.outerHTML : null };
    });
  }, SVG_CONTAINER_SELECTORS);

  const results: {
    index: number;
    dataUrl: string;
    width: number;
    height: number;
  }[] = [];

  for (const { index, svgHtml } of svgContents) {
    if (!svgHtml) continue;

    const svgPage = await browser.newPage();
    await svgPage.setViewport({
      width: 1200,
      height: 2000,
      deviceScaleFactor: 2,
    });
    await svgPage.setContent(
      `<!DOCTYPE html>
<html><head><style>
  body { margin: 0; padding: 0; background: #fff; }
  svg { width: 1152px; height: auto; display: block; }
</style></head><body>${svgHtml}</body></html>`,
      { waitUntil: 'load' },
    );
    // setContent no longer accepts networkidle* (puppeteer 25); equivalent wait:
    await svgPage.waitForNetworkIdle({ idleTime: 500, concurrency: 0 });

    const svgHandle = await svgPage.$('svg');
    if (svgHandle) {
      const screenshot = await svgHandle.screenshot({ type: 'png' });
      const box = await svgHandle.boundingBox();
      if (box && box.width > 0 && box.height > 0) {
        results.push({
          index,
          dataUrl: `data:image/png;base64,${Buffer.from(screenshot).toString('base64')}`,
          width: Math.ceil(box.width),
          height: Math.ceil(box.height),
        });
      }
    }
    await svgPage.close();
  }

  return results;
}
