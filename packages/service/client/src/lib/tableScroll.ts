/**
 * Sideways scrolling for a rendered document's tables: each is wrapped in a `.table-scroll` element (styled in `index.css`), so a table wider than its card scrolls inside it instead of crossing its border (#407). Changes the DOM it is given.
 */

/** The wrapper's class. */
const TABLE_SCROLL_CLASS = 'table-scroll';

/** Selects the wrapper. */
export const TABLE_SCROLL_SELECTOR = `.${TABLE_SCROLL_CLASS}`;

/**
 * Wrap every outermost table of `container` that isn't wrapped yet; a table
 * inside another scrolls with it.
 *
 * @param container - The rendered document.
 */
export function initTableScroll(container: HTMLElement): void {
  for (const table of container.querySelectorAll('table')) {
    if (table.parentElement?.closest(`table, ${TABLE_SCROLL_SELECTOR}`))
      continue;
    const wrapper = document.createElement('div');
    wrapper.className = TABLE_SCROLL_CLASS;
    table.replaceWith(wrapper);
    wrapper.append(table);
  }
}
