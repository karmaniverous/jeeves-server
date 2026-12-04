// @vitest-environment node
/**
 * Only the renderer's own task-list checkboxes survive the sanitizer (T30,
 * #351 owner decision 6c, confirmed in the browser by T22 finding 27): the
 * renderer marks each with a secret of the process, which the sanitizer
 * requires and then removes. A hand-written
 * `<input type="checkbox" class="task-list-item-checkbox">` is removed like
 * any other input, and toggle-checkbox doesn't count it.
 */

import { describe, expect, it } from 'vitest';

import { parseMarkdown } from './markdown.js';
import { sanitizeHtml } from './sanitize.js';
import { TASK_MARK, taskCheckboxLines } from './taskList.js';

const FORGED =
  '<input type="checkbox" class="task-list-item-checkbox" checked="">';

/** Render Markdown and sanitize it, as a page view does. */
const page = (markdown: string) => sanitizeHtml(parseMarkdown(markdown).html);

/** The checkboxes a page shows, with their attributes. */
const checkboxes = (html: string) => html.match(/<input[^>]*>/g) ?? [];

describe('task-list checkboxes', () => {
  it('keeps the checkboxes the renderer wrote, numbered, without its mark', () => {
    const html = page('- [ ] one\n- [x] two\n');
    const boxes = checkboxes(html);
    expect(boxes).toHaveLength(2);
    expect(boxes[0]).toContain('data-checkbox-index="0"');
    expect(boxes[1]).toContain('checked=""');
    expect(boxes[1]).toContain('data-checkbox-index="1"');
    expect(html).not.toContain(TASK_MARK);
    expect(html).not.toContain('data-task-mark');
  });

  it.each([
    ['in a paragraph', `${FORGED} not a task\n`],
    ['first in a list item', `- ${FORGED} forged\n`],
    ['beside a real one', `- [ ] real ${FORGED}\n`],
    ['in a table cell', `| a |\n| - |\n| ${FORGED} |\n`],
  ])('removes a hand-written one %s', (_where, markdown) => {
    const boxes = checkboxes(page(markdown));
    expect(boxes.filter((b) => !b.includes('data-checkbox-index'))).toEqual([]);
    expect(boxes.length).toBe(markdown.includes('[ ]') ? 1 : 0);
  });

  it("removes one that copies the mark's name with a guessed value", () => {
    const markdown = `- <input data-task-mark="${'0'.repeat(32)}" type="checkbox" class="task-list-item-checkbox"> x\n`;
    expect(checkboxes(page(markdown))).toEqual([]);
  });

  it('counts only the renderer’s checkboxes for toggle-checkbox (#286)', () => {
    expect(taskCheckboxLines(`- ${FORGED} forged\n- [ ] real\n`)).toEqual([2]);
  });
});
