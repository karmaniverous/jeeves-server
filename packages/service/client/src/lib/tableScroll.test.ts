/**
 * A rendered document's tables get one scrolling wrapper each, however often the view renders, with the table (and its source lines) kept as it is.
 */
import { describe, expect, it } from 'vitest';

import { initTableScroll } from './tableScroll';

describe('initTableScroll', () => {
  it('wraps each outermost table once, a nested one with its parent', () => {
    const container = document.createElement('div');
    container.innerHTML =
      '<p>a</p><table data-source-start="3"><tbody><tr><td><table id="inner"></table></td></tr></tbody></table>' +
      '<blockquote><table id="quoted"></table></blockquote>';
    const outer = container.querySelector('table')!;
    initTableScroll(container);
    initTableScroll(container);
    const wrappers = [...container.querySelectorAll('.table-scroll')];
    expect(wrappers.map((w) => w.firstElementChild)).toEqual([
      outer,
      container.querySelector('#quoted'),
    ]);
    expect(wrappers[0].previousElementSibling?.tagName).toBe('P');
    expect(outer.dataset.sourceStart).toBe('3');
    expect(container.querySelector('#inner')?.closest('.table-scroll')).toBe(
      wrappers[0],
    );
  });
});
