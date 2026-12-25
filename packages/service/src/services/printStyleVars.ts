/**
 * What a named print style can read about its document (#418): every front
 * matter key, the document's title and the header title, as the names and
 * values put on the page's root element before printing. CSS page margin
 * boxes inherit custom properties from there. Pure.
 *
 * @packageDocumentation
 */

import path from 'node:path';

type FrontMatterData = Record<string, unknown>;

/** One front matter value: its reduced name and its text. */
export interface PrintStyleValue {
  /** The name after `--fm-` and `data-fm-`. */
  name: string;
  /** The value as plain text. */
  text: string;
}

const isMapping = (value: unknown): value is FrontMatterData =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Whether a value is text, a number or a boolean. */
const isScalar = (value: unknown): value is string | number | boolean =>
  ['string', 'number', 'boolean'].includes(typeof value);

/** A scalar as text; `undefined` for anything else or blank text. */
function scalarText(value: unknown): string | undefined {
  return isScalar(value) ? String(value).trim() || undefined : undefined;
}

/** A front matter value as text: lists and mappings as JSON, `null` as nothing. */
function valueText(value: unknown): string {
  if (isScalar(value)) return String(value);
  return value === null ? '' : JSON.stringify(value);
}

/** A front matter key as part of a name: lower case, only `a-z`, `0-9` and `-`. */
function reduceKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9-]/g, '');
}

/**
 * Every front matter key as a name and a text, nested keys joined with `-`.
 * The first key to come to a name has it (whole-number keys come
 * before the others, as in any JavaScript object); a key with nothing left of it is
 * skipped, with what it holds. A YAML alias inside its own anchor is
 * skipped too: it has no end and no JSON.
 *
 * @param data - The parsed front matter, `jeeves` mapping included.
 * @returns The values, in the order of the keys.
 */
export function frontMatterValues(
  data: FrontMatterData | null,
): PrintStyleValue[] {
  const values = new Map<string, string>();
  const add = (mapping: FrontMatterData, prefix: string): void => {
    for (const [key, value] of Object.entries(mapping)) {
      const reduced = reduceKey(key);
      if (reduced === '' || isCyclic(value)) continue;
      const name = `${prefix}${reduced}`;
      if (!values.has(name)) values.set(name, valueText(value));
      if (isMapping(value)) add(value, `${name}-`);
    }
  };
  add(data ?? {}, '');
  return Array.from(values, ([name, text]) => ({ name, text }));
}

/** Whether a value holds itself (`a: &x { b: *x }`). */
function isCyclic(value: unknown, ancestors: unknown[] = []): boolean {
  if (typeof value !== 'object' || value === null) return false;
  if (ancestors.includes(value)) return true;
  return Object.values(value).some((v) => isCyclic(v, [...ancestors, value]));
}

/**
 * Text as a CSS string token, quotes included.
 *
 * @param text - Any text.
 * @returns The string, its quotes, backslashes and line breaks escaped.
 */
export function cssString(text: string): string {
  const escaped = text
    .replace(/["\\]/g, '\\$&')
    .replace(/\r\n|[\n\r\f]/g, '\\a ')
    .replaceAll('\0', '\\fffd ');
  return `"${escaped}"`;
}

/**
 * The titles a print style can use.
 *
 * @param data - The parsed front matter.
 * @param firstHeading - The text of the rendered document's first H1.
 * @param fileName - The document's file name.
 * @returns The document's title (front matter `title`, else the first H1,
 *   else the file name without its extension) and the running header's
 *   (`jeeves.printTitle`, else the document's).
 */
export function printTitles(
  data: FrontMatterData | null,
  firstHeading: string | null,
  fileName: string,
): { document: string; header: string } {
  const heading = firstHeading?.replace(/\s+/g, ' ');
  const document =
    scalarText(data?.title) ?? scalarText(heading) ?? path.parse(fileName).name;
  const jeeves = data?.jeeves;
  const printTitle = isMapping(jeeves) ? jeeves.printTitle : undefined;
  return { document, header: scalarText(printTitle) ?? document };
}
