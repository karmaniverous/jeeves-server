/**
 * A Markdown file as lines that remember their own line endings, so a block
 * mutation changes no byte outside the lines it edits: CRLF, LF and mixed
 * files keep their endings, and the file keeps or lacks its final line
 * break as it did (#286). Pure.
 *
 * @packageDocumentation
 */

/** One line: its text and the break after it (`''` for the last line). */
export interface SourceLine {
  /** The line's text, without its break. */
  text: string;
  /** `'\r\n'`, `'\n'`, a lone `'\r'`, or `''` at the end of the file. */
  eol: string;
}

/** Any line break: CRLF, LF or a lone CR, as markdown-it counts lines. */
export const LINE_BREAK = /\r\n|\r|\n/;

/**
 * A file's own line break: the first one in it, `\n` when it has none (the
 * rule block mutations write new lines by, #286; `fileEdit`, Decision 93).
 *
 * @param content - The file's text.
 * @returns `'\r\n'`, `'\n'` or `'\r'`.
 */
export const eolOf = (content: string): string =>
  LINE_BREAK.exec(content)?.[0] ?? '\n';

/**
 * A text with every line break written as `eol`.
 *
 * @param text - The text.
 * @param eol - The line break to write.
 * @returns The text, its line breaks converted.
 */
export const withEol = (text: string, eol: string): string =>
  text.replace(new RegExp(LINE_BREAK.source, 'g'), eol);

/**
 * Split a file into lines at CRLF, LF or a lone CR, as markdown-it counts
 * them, so a line number means the line the renderer mapped. A file ending
 * in a break has an empty last line.
 *
 * @param content - The file.
 * @returns Its lines.
 */
export function splitLines(content: string): SourceLine[] {
  const parts = content.split(new RegExp(`(${LINE_BREAK.source})`));
  const lines: SourceLine[] = [];
  for (let i = 0; i < parts.length; i += 2)
    lines.push({ text: parts[i], eol: parts[i + 1] ?? '' });
  return lines;
}

/**
 * Join lines back into a file.
 *
 * @param lines - The lines.
 * @returns The file.
 */
export function joinLines(lines: readonly SourceLine[]): string {
  return lines.map((line) => line.text + line.eol).join('');
}

/**
 * The break new lines get: the file's first, or LF for a one-line file.
 *
 * @param lines - The file's lines.
 * @returns The break.
 */
function fileEol(lines: readonly SourceLine[]): string {
  return lines.find((line) => line.eol !== '')?.eol ?? '\n';
}

/**
 * The text of lines `start` to `end` (1-based, inclusive), joined with LF.
 *
 * @param lines - The file's lines.
 * @param start - First line.
 * @param end - Last line.
 * @returns Their text.
 */
export function linesText(
  lines: readonly SourceLine[],
  start: number,
  end: number,
): string {
  return lines
    .slice(start - 1, end)
    .map((line) => line.text)
    .join('\n');
}

/**
 * Replace `deleteCount` lines from index `start` (0-based) with `texts`, in
 * place. New lines end with the file's break; the last of them ends as the
 * last replaced line did. Removing the file's last line moves its ending
 * (none) to the line before; appending after it gives that line a break.
 *
 * @param lines - The file's lines (changed).
 * @param start - Index of the first line to replace.
 * @param deleteCount - Lines to remove.
 * @param texts - Lines to insert, without breaks.
 */
export function replaceLines(
  lines: SourceLine[],
  start: number,
  deleteCount: number,
  texts: readonly string[],
): void {
  const eol = fileEol(lines);
  const endedWithBreak = endsWithBreak(lines);
  const end = start + deleteCount;
  const items = texts.map((text) => ({ text, eol }));
  const last = items.at(-1);
  if (end === lines.length && start > 0) {
    if (deleteCount === 0 && last) {
      // Appending after the last line: it gains a break, the new last
      // line ends the file as that line did.
      last.eol = lines[start - 1].eol;
      lines[start - 1].eol = eol;
    } else if (!last) {
      // Removing the tail: the line before now ends the file.
      lines[start - 1].eol = lines[end - 1].eol;
    }
  }
  if (deleteCount > 0 && last) last.eol = lines[end - 1].eol;
  lines.splice(start, deleteCount, ...items);
  // A file that ended with a break still does after an edit or insert at
  // its empty last line.
  const tail = lines.at(-1);
  if (endedWithBreak && tail && tail.text !== '') {
    tail.eol = eol;
    lines.push({ text: '', eol: '' });
  }
}

/** Whether the file ends with a break: its last line is the empty one after it. */
function endsWithBreak(lines: readonly SourceLine[]): boolean {
  const tail = lines[lines.length - 1];
  return lines.length > 1 && tail.text === '' && tail.eol === '';
}
