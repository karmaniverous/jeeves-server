import { describe, expect, it } from 'vitest';

import { cellSource, rowCells, sourceLines } from './blockHoverCells';

describe('blockHoverCells', () => {
  it('counts lines as the server does, a lone CR included', () => {
    expect(sourceLines('a\r\nb\rc\nd')).toEqual(['a', 'b', 'c', 'd']);
  });

  it.each([
    ['| a | b |', ['a', 'b']],
    ['a | b', ['a', 'b']],
    ['| a\\|b | c |', ['a\\|b', 'c']],
    ['> | a | b |', ['a', 'b']],
    ['> > a | b', ['a', 'b']],
  ])('reads the data cells of %s', (line, cells) => {
    expect(rowCells(line)).toEqual(cells);
  });

  it('finds no source for a cell outside a mapped table', () => {
    /** A cell in a row appended straight to a table (no thead or tbody). */
    const cellIn = (table: HTMLTableElement) => {
      const td = document.createElement('td');
      table.appendChild(document.createElement('tr')).appendChild(td);
      return td;
    };
    const mapped = document.createElement('table');
    mapped.setAttribute('data-source-start', '1');
    expect(cellSource(cellIn(document.createElement('table')), '| a |')).toBe(
      null,
    );
    expect(cellSource(cellIn(mapped), '| a |')).toBeNull();
    expect(cellSource(document.createElement('td'), '| a |')).toBeNull();
  });

  it("copies a block-quoted table's first cell, not the quote marker", () => {
    const host = document.createElement('div');
    host.innerHTML = `<blockquote><table data-source-start="2" data-source-end="4">
  <thead><tr><th>A</th><th>B</th></tr></thead>
  <tbody><tr><td>1</td><td>2</td></tr></tbody>
</table></blockquote>`;
    const source = 'x\r> | A | B |\n> |---|---|\n> | `1` | 2 |';
    expect(cellSource(host.querySelector('td')!, source)).toBe('`1`');
    expect(cellSource(host.querySelector('th')!, source)).toBe('A');
  });
});
