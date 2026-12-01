/**
 * Which `<style>` sheets the sanitizer keeps (Decision 54): page-wide CSS
 * can read the page through selectors (`a[href^="…k=a"]`, a share key in
 * a link) and report it by loading a URL, so a sheet is kept only when it
 * loads nothing from another origin and hides nothing behind escapes.
 * Rendered diagrams' sheets (same-document and `data:` URLs) pass. Pure.
 *
 * @packageDocumentation
 */

/** A URL with a scheme, or protocol-relative. */
const OTHER_ORIGIN = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;

/** The start of an unquoted `url()` argument. */
const UNQUOTED_URL = /^url\(\s*[^\s"']/i;

/**
 * Whether a URL in CSS stays in the document or on the server's origin.
 *
 * @param url - A string or `url()` argument.
 * @returns `true` for `data:` and relative URLs (`#…` among them).
 */
function isLocalUrl(url: string): boolean {
  const target = url.trim().toLowerCase();
  return target.startsWith('data:') || !OTHER_ORIGIN.test(target);
}

/**
 * Every value in a sheet a browser could load as a URL: each string, and
 * each unquoted `url()` argument, read as CSS tokenizes them (comments
 * skipped, a string ends at its own quote, a line break or the end of the
 * sheet).
 *
 * @param css - The sheet's text (without escapes).
 * @returns The values.
 */
function urlCandidates(css: string): string[] {
  const found: string[] = [];
  let i = 0;
  while (i < css.length) {
    const char = css[i];
    if (css.startsWith('/*', i)) {
      const end = css.indexOf('*/', i + 2);
      i = end < 0 ? css.length : end + 2;
    } else if (char === '"' || char === "'") {
      let end = i + 1;
      while (end < css.length && css[end] !== char && css[end] !== '\n') end++;
      found.push(css.slice(i + 1, end));
      i = end + 1;
    } else if (UNQUOTED_URL.test(css.slice(i, i + 32))) {
      const start = css.indexOf('(', i) + 1;
      const end = css.indexOf(')', start);
      found.push(css.slice(start, end < 0 ? css.length : end));
      i = end < 0 ? css.length : end + 1;
    } else i++;
  }
  return found;
}

/**
 * Whether a style sheet may be kept.
 *
 * @param css - The sheet's text.
 * @returns `false` when it uses escapes (which could spell a URL or rule
 *   past these checks), `@import`, `image-set()`, or a string or `url()`
 *   naming another origin.
 */
export function isSafeCss(css: string): boolean {
  if (css.includes('\\') || /@import|image-set/i.test(css)) return false;
  return urlCandidates(css).every(isLocalUrl);
}
