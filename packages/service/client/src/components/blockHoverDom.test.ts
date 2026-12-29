import { describe, expect, it } from 'vitest';

import { editFor } from './blockHoverDom';

/** A detached element from HTML. */
function html(markup: string): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = markup;
  return host;
}

const TABLE = `<table data-source-start="3" data-source-end="6">
  <thead><tr><th>A</th><th>B</th></tr></thead>
  <tbody><tr><td>1</td><td> two </td></tr><tr><td>3</td><td></td></tr></tbody>
</table>`;

const SOURCE = 'l1\nl2\r\n| A | B |\n|---|---|\n| 1 | two |\n| 3 | |';

describe('blockHoverDom', () => {
  it(
    'edits a cell at its row line and column (header at the table start, body rows after the delimiter)',
    {
      meta: {
        harm: 'data-loss',
        catches: 'Editing a cell changes the cell of another row.',
      },
    },
    () => {
      const host = html(TABLE);
      const cells = host.querySelectorAll('th, td');
      expect(editFor(cells[1], SOURCE)).toEqual({
        label: 'cell',
        mode: { kind: 'edit-cell', line: 3, col: 1, content: 'B' },
      });
      expect(editFor(cells[3], SOURCE)?.mode).toEqual({
        kind: 'edit-cell',
        line: 5,
        col: 1,
        content: 'two',
      });
      expect(editFor(cells[4], SOURCE)?.mode).toMatchObject({
        line: 6,
        col: 0,
      });
      // An empty cell opens empty.
      expect(editFor(cells[5], SOURCE)?.mode).toMatchObject({
        line: 6,
        col: 1,
        content: '',
      });
    },
  );
});
