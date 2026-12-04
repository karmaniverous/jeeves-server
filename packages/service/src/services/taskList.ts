/**
 * The renderer's task-list checkboxes: markdown-it-task-lists with each
 * checkbox it renders marked by a per-process secret (`data-task-mark`), so
 * the sanitizer keeps exactly those and a hand-written
 * `<input type="checkbox" class="task-list-item-checkbox">` is removed like
 * any other input (T30, #351 owner decision 6c); and where a Markdown
 * file's checkboxes are: the source line of each, in the order the renderer
 * numbers them (`data-checkbox-index`), so toggle-checkbox index N is the
 * checkbox the page showed as N; task syntax inside code fences is not a
 * checkbox (#286). Reads no files.
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';

import MarkdownIt, {
  type MarkdownIt as MarkdownItInstance,
  type Token,
} from 'markdown-it';
import taskLists from 'markdown-it-task-lists';

import { parseFrontMatter } from './frontMatter.js';

/** Class markdown-it-task-lists gives the checkboxes it renders. */
export const TASK_CHECKBOX_CLASS = 'task-list-item-checkbox';

/** The attribute that marks the renderer's own task-list checkboxes. */
export const TASK_MARK_ATTRIBUTE = 'data-task-mark';

/**
 * The mark's value: a secret of this process. Authored HTML can't know it,
 * and it never leaves the server: the sanitizer removes the attribute.
 */
export const TASK_MARK = crypto.randomBytes(16).toString('hex');

/** True when an inline token's text opens with task syntax, as task lists read it. */
const opensWithTask = (token: Token): boolean =>
  /^\[[ xX]\] /.test(token.content);

/**
 * True when `tokens[i]` is the inline text of a list item's paragraph that
 * opens with task syntax: the item markdown-it-task-lists makes a task.
 *
 * @param tokens - The block tokens.
 * @param i - An index.
 * @returns Whether it is.
 */
const isTaskItem = (tokens: Token[], i: number): boolean =>
  i >= 2 &&
  tokens[i].type === 'inline' &&
  tokens[i - 1].type === 'paragraph_open' &&
  tokens[i - 2].type === 'list_item_open' &&
  opensWithTask(tokens[i]);

/**
 * Use markdown-it-task-lists with its checkboxes marked: before it runs,
 * the items it will make tasks are flagged; after, the checkbox it put
 * first in each flagged item carries {@link TASK_MARK}. An authored input,
 * wherever it stands, is never flagged.
 *
 * @param md - The parser.
 */
export function useTaskLists(md: MarkdownItInstance): void {
  md.use(taskLists as (md: MarkdownItInstance) => void);
  const flagged = new WeakSet<Token>();
  md.core.ruler.before('github-task-lists', 'jeeves-task-items', (state) => {
    state.tokens.forEach((token, i) => {
      if (isTaskItem(state.tokens, i)) flagged.add(token);
    });
  });
  md.core.ruler.after('github-task-lists', 'jeeves-task-mark', (state) => {
    for (const token of state.tokens) {
      const checkbox = token.children?.[0];
      if (!flagged.has(token) || checkbox?.type !== 'html_inline') continue;
      checkbox.content = checkbox.content.replace(
        /^<input /,
        `<input ${TASK_MARK_ATTRIBUTE}="${TASK_MARK}" `,
      );
    }
  });
}

/** A parser with the renderer's block rules and task lists. */
const parser = new MarkdownIt({ html: true });
useTaskLists(parser);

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
      first.content.includes(`${TASK_MARK_ATTRIBUTE}="${TASK_MARK}"`)
    )
      lines.push(token.map[0] + 1 + frontMatter.lineCount);
  }
  return lines;
}
