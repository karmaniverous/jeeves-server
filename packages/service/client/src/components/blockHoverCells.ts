/**
 * Source helpers of the block hover controls: a file's lines as the server
 * counts them, and where a table cell's Markdown is. Cells are counted as
 * the server's edit-cell counts them: column 0 is the first data cell, also
 * in a table inside a block quote. Pure apart from reading the DOM.
 */

/** Any line break: CRLF, LF or a lone CR, as markdown-it and the server count lines. */
const BREAK = /\r\n|\r|\n/;

/** A file's source lines, without their breaks. */
export function sourceLines(content: string): string[] {
  return content.split(BREAK);
}

/** A line-number attribute of `el` (0 when absent). */
export const lineAttr = (el: Element, name: string): number =>
  parseInt(el.getAttribute(name) ?? '0', 10);

/** A table cell's place in the source: its row's line and its column. */
export interface CellPosition {
  line: number;
  col: number;
}

/** Where a table cell's text is in the source, or `null` when unmapped. */
export function cellPosition(el: Element): CellPosition | null {
  const row = el.closest('tr');
  const table = el.closest('table');
  if (!row || !table) return null;
  const tableStart = lineAttr(table, 'data-source-start');
  if (!tableStart) return null;

  const isHeader = row.closest('thead') !== null;
  let rowLine: number;
  if (isHeader) {
    rowLine = tableStart;
  } else {
    const tbody = row.closest('tbody');
    if (!tbody) return null;
    const bodyRows = Array.from(tbody.querySelectorAll(':scope > tr'));
    const rowIndex = bodyRows.indexOf(row as HTMLTableRowElement);
    rowLine = tableStart + 2 + rowIndex;
  }

  return { line: rowLine, col: Array.from(row.children).indexOf(el) };
}

/**
 * A table row's cell texts as written in the source, trimmed: after any
 * block-quote prefix, split on unescaped pipes (an escaped `\|` stays in
 * its cell), without the empty edges a leading or trailing pipe leaves.
 *
 * @param line - The row's source line.
 * @returns Its cells.
 */
export function rowCells(line: string): string[] {
  const body = line.replace(/^[\s>]*/, '');
  const cells = body.split(/(?<!\\)\|/);
  const trimmed = body.trimEnd();
  const start = body.startsWith('|') ? 1 : 0;
  const end =
    trimmed.endsWith('|') && !trimmed.endsWith('\\|')
      ? cells.length - 1
      : cells.length;
  return cells.slice(start, end).map((cell) => cell.trim());
}

/** A table cell's source text, or `null` when unmapped or empty. */
export function cellSource(el: Element, rawContent: string): string | null {
  const position = cellPosition(el);
  if (!position) return null;
  const line = sourceLines(rawContent)[position.line - 1];
  return (line && rowCells(line)[position.col]) || null;
}
