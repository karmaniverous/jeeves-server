/**
 * Which `<style>` sheets the sanitizer keeps (Decision 54): page-wide CSS
 * can read the page through selectors (`a[href^="…k=a"]`, a share key in
 * a link) and report it by loading a URL, so a sheet is kept only when it
 * loads nothing from another origin and hides nothing behind escapes.
 * Rendered diagrams' sheets (same-document and `data:` URLs) pass. Pure.
 *
 * @packageDocumentation
 */

/** Every `url(…)` argument, quoted or not. */
const URL_ARGUMENT = /url\(\s*(['"]?)([^'")]*)\1/gi;

/** A URL with a scheme, or protocol-relative. */
const OTHER_ORIGIN = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;

/**
 * Whether a URL in CSS stays in the document or on the server's origin.
 *
 * @param url - The `url()` argument.
 * @returns `true` for `data:` and relative URLs (`#…` among them).
 */
function isLocalUrl(url: string): boolean {
  const target = url.trim().toLowerCase();
  return target.startsWith('data:') || !OTHER_ORIGIN.test(target);
}

/**
 * Whether a style sheet may be kept.
 *
 * @param css - The sheet's text.
 * @returns `false` when it uses escapes (which could spell a URL or rule
 *   past these checks), `@import`, `image-set()`, or a `url()` that leaves
 *   the document and the server's origin.
 */
export function isSafeCss(css: string): boolean {
  if (css.includes('\\') || /@import|image-set/i.test(css)) return false;
  return [...css.matchAll(URL_ARGUMENT)].every(([, , url]) => isLocalUrl(url));
}
