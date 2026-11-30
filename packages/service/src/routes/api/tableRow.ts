/**
 * A Markdown table row as edit-cell addresses it: any block-quote prefix
 * (`> `), then cells split on unescaped pipes, without the empty edges a
 * leading or trailing pipe leaves. Column 0 is the first data cell, also
 * inside a block quote. Pure.
 *
 * @packageDocumentation
 */

/** A row split for editing; joining `prefix` and `parts` with `|` gives the line back. */
export interface TableRow {
  /** Indentation and block-quote markers before the row. */
  prefix: string;
  /** The text between pipes, edges included. */
  parts: string[];
  /** Index in `parts` of column 0. */
  first: number;
  /** Number of data cells. */
  count: number;
}

/**
 * Split a table row's source line.
 *
 * @param line - The line, without its break.
 * @returns The row.
 */
export function splitTableRow(line: string): TableRow {
  const body = line.replace(/^[\s>]*/, '');
  const prefix = line.slice(0, line.length - body.length);
  const parts = body.split(/(?<!\\)\|/);
  const first = body.startsWith('|') ? 1 : 0;
  const trimmed = body.trimEnd();
  const trailing = trimmed.endsWith('|') && !trimmed.endsWith('\\|');
  const end = trailing ? parts.length - 1 : parts.length;
  return { prefix, parts, first, count: Math.max(0, end - first) };
}

/**
 * Join a row back into its line.
 *
 * @param row - The row.
 * @returns The line.
 */
export function joinTableRow(row: TableRow): string {
  return row.prefix + row.parts.join('|');
}
