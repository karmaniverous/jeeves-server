/**
 * Where a Markdown file's task-list checkboxes are: the source line of each
 * checkbox markdown-it-task-lists renders, in the order the renderer numbers
 * them (`data-checkbox-index`), so toggle-checkbox index N is the checkbox
 * the page showed as N; task syntax inside code fences is not a checkbox
 * (#286). Pure.
 *
 * @packageDocumentation
 */

import MarkdownIt, { type MarkdownIt as MarkdownItInstance } from 'markdown-it';
import taskLists from 'markdown-it-task-lists';

import { parseFrontMatter } from './frontMatter.js';

/** Class markdown-it-task-lists gives the checkboxes it renders. */
export const TASK_CHECKBOX_CLASS = 'task-list-item-checkbox';

/** A parser with the renderer's block rules and task lists. */
const parser = new MarkdownIt({ html: true }).use(
  taskLists as (md: MarkdownItInstance) => void,
);

/**
 * The 1-based source line of each task-list checkbox, in document order.
 *
 * @param markdown - The whole file, front matter included.
 * @returns The lines.
 */
export function taskCheckboxLines(markdown: string): number[] {
  const { frontMatter, body } = parseFrontMatter(markdown);
  const lines: number[] = [];
  for (const token of parser.parse(body, {})) {
    const first = token.children?.[0];
    if (
      token.type === 'inline' &&
      token.map &&
      first?.type === 'html_inline' &&
      first.content.includes(TASK_CHECKBOX_CLASS)
    )
      lines.push(token.map[0] + 1 + frontMatter.lineCount);
  }
  return lines;
}
