/**
 * Table cells of a DOCX export. The converter starts a paragraph for every piece of text and every element directly in a cell, so a sentence with code, bold text or a link in it came out as one line for each. Joined in a paragraph of their own, they stay on one line. Changes the page it is given.
 *
 * @packageDocumentation
 */

import type { Page } from 'puppeteer-core';

/**
 * Put each run of text and inline elements directly in a table cell in a
 * paragraph. Blocks in the cell (lists, paragraphs, diagrams) and cells of
 * plain text alone stay as they are.
 *
 * @param page - The rendered page.
 */
export async function joinCellText(page: Page): Promise<void> {
  // Runs in the page.
  await page.$$eval('td, th', (cells) => {
    // Print styles make a picture a block, but it sits in its sentence.
    const isInline = (node: ChildNode) =>
      !(node instanceof Element) ||
      node.tagName === 'IMG' ||
      getComputedStyle(node).display.startsWith('inline');

    const wrap = (run: ChildNode[]) => {
      if (!run.some((node) => node instanceof Element)) return;
      const p = document.createElement('p');
      run[0].before(p);
      p.append(...run);
      // The converter shades code directly in a cell, but not in a paragraph.
      p.querySelectorAll('code').forEach((code) => {
        code.style.backgroundColor = '#f4f4f4';
      });
    };

    for (const cell of cells) {
      let run: ChildNode[] = [];
      for (const node of [...cell.childNodes]) {
        if (isInline(node)) {
          run.push(node);
          continue;
        }
        wrap(run);
        run = [];
      }
      wrap(run);
    }
  });
}
