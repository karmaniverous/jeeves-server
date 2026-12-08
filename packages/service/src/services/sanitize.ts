/**
 * The content-safety sanitizer (Decisions 54, 62): every HTML fragment the
 * server sends for display (rendered Markdown, CSV, diagram SVG, SVG files)
 * goes through {@link sanitizeHtml} or {@link sanitizeSvg}, an allow-list
 * DOMPurify pass on a server-side jsdom window. Pure: no I/O.
 *
 * @packageDocumentation
 */

import createDOMPurify, {
  type Config,
  type DOMPurify,
  type UponSanitizeAttributeHookEvent,
} from 'dompurify';
import { JSDOM } from 'jsdom';

import { isSafeCss } from './sanitizeCss.js';
import {
  ALLOWED_ATTRIBUTES,
  ALLOWED_ELEMENTS,
  ALLOWED_URL,
  KEPT_DATA_VALUES,
  URL_ATTRIBUTES,
} from './sanitizePolicy.js';
import {
  TASK_CHECKBOX_CLASS,
  TASK_MARK,
  TASK_MARK_ATTRIBUTE,
} from './taskList.js';

/** The allow-list as DOMPurify configuration. */
const CONFIG: Config = {
  // A fragment that starts with `<style>` keeps it (not moved to `<head>`).
  FORCE_BODY: true,
  ALLOWED_TAGS: [...ALLOWED_ELEMENTS],
  ALLOWED_ATTR: [...ALLOWED_ATTRIBUTES],
  ALLOWED_URI_REGEXP: ALLOWED_URL,
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: true,
  // `id` can't clobber `document` without `name` (not allowed), and
  // heading slugs such as `title` or `links` must survive for anchors.
  SANITIZE_DOM: false,
};

/**
 * Whether an `input` is a task-list checkbox the renderer wrote, the only
 * input kept: `<input type="checkbox" class="task-list-item-checkbox">`
 * carrying the renderer's secret mark (`taskList.ts`), which the allow-list
 * then removes. A hand-written one has no mark (T30, #351 owner
 * decision 6c).
 *
 * @param node - The element.
 * @returns Whether it is.
 */
function isTaskCheckbox(node: Element): boolean {
  return (
    node.getAttribute('type')?.toLowerCase() === 'checkbox' &&
    node.classList.contains(TASK_CHECKBOX_CLASS) &&
    node.getAttribute(TASK_MARK_ATTRIBUTE) === TASK_MARK
  );
}

/**
 * Drop URL attributes the allow-list's URL rule can't decide: `use`
 * references outside the document, and `data:` URLs other than images
 * (DOMPurify keeps any `data:` URL on an image element). Scheme and
 * media type compare without case, and a URL without its surrounding
 * spaces, as a browser reads them.
 *
 * @param node - The element.
 * @param data - The attribute being sanitized.
 */
function checkUrl(node: Element, data: UponSanitizeAttributeHookEvent): void {
  if (!URL_ATTRIBUTES.has(data.attrName)) return;
  const url = data.attrValue.trim().toLowerCase();
  if (node.nodeName.toLowerCase() === 'use')
    data.keepAttr = url.startsWith('#');
  else if (url.startsWith('data:'))
    data.keepAttr = url.startsWith('data:image/');
}

/**
 * Whether a `<style>` element may stay: text only, and a sheet
 * {@link isSafeCss} keeps. A child element (an SVG `<title>` the browser
 * leaves out of the sheet, or a `<foreignObject>` the allow-list removes,
 * joining the text around it) would make the checked text differ from the
 * sheet the browser applies (T30, #351 finding 3).
 *
 * @param style - The element.
 * @returns Whether it is safe.
 */
const isSafeSheet = (style: Element): boolean =>
  style.childElementCount === 0 && isSafeCss(style.textContent);

/**
 * Check every `<style>` left after sanitizing again, as the browser will
 * read it, and remove each one that isn't safe. Defence in depth, as the
 * spec asks: no input is known that the first pass keeps and this one
 * removes, since a `<style>` with element children is already gone.
 *
 * @param root - The sanitized body or SVG root.
 */
export function recheckStyles(root: Element): void {
  for (const style of root.querySelectorAll('style'))
    if (!isSafeSheet(style)) style.remove();
}

/** A sanitizer and the window it runs on. */
interface Sanitizer {
  purify: DOMPurify;
  serializeXml: (node: Node) => string;
}

/** The configured sanitizer on its own jsdom window. */
function createSanitizer(): Sanitizer {
  const { window } = new JSDOM('');
  const purify = createDOMPurify(window);
  purify.addHook('uponSanitizeElement', (node, data) => {
    if (data.tagName === 'input' && !isTaskCheckbox(node as Element))
      (node as Element).remove();
    if (data.tagName === 'style' && !isSafeSheet(node as Element))
      (node as Element).remove();
  });
  purify.addHook('uponSanitizeAttribute', (node, data) => {
    // Values the renderer could not have written are dropped: the client
    // puts some of them into markup.
    // A Map: an attribute named `constructor` finds nothing.
    const pattern = KEPT_DATA_VALUES.get(data.attrName);
    if (pattern && !pattern.test(data.attrValue)) data.keepAttr = false;
    else checkUrl(node, data);
  });
  const serializer = new window.XMLSerializer();
  return {
    purify,
    serializeXml: (node) => serializer.serializeToString(node),
  };
}

let sanitizer: Sanitizer | undefined;

/** The shared sanitizer, created on first use. */
function getSanitizer(): Sanitizer {
  sanitizer ??= createSanitizer();
  return sanitizer;
}

/**
 * Sanitize an HTML fragment for display.
 *
 * @param html - The fragment.
 * @returns The fragment with everything outside the allow-list removed,
 *   serialized as HTML; empty when DOMPurify can't parse it.
 */
export function sanitizeHtml(html: string): string {
  const body = getSanitizer().purify.sanitize(html, {
    ...CONFIG,
    RETURN_DOM: true,
  });
  // Input DOMPurify couldn't parse displays as nothing.
  if (!body) return '';
  recheckStyles(body);
  return body.innerHTML;
}

/**
 * Sanitize an SVG document for display: its root `svg` element through the
 * allow-list, serialized as XML, so it stays a valid `image/svg+xml`
 * document and parses the same as HTML.
 *
 * @param svg - The SVG text (an XML prolog and comments are dropped).
 * @returns The sanitized SVG, or an empty string when there is no `svg`
 *   element or DOMPurify can't parse the input.
 */
export function sanitizeSvg(svg: string): string {
  const { purify, serializeXml } = getSanitizer();
  const fragment = purify.sanitize(svg, {
    ...CONFIG,
    RETURN_DOM_FRAGMENT: true,
  });
  if (!fragment) return '';
  const root = [...fragment.children].find(
    (child) => child.nodeName.toLowerCase() === 'svg',
  );
  if (!root) return '';
  recheckStyles(root);
  return serializeXml(root);
}
