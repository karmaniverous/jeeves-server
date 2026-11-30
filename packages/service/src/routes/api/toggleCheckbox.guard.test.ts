/**
 * toggleCheckbox never rewrites a line that has no checkbox marker, even
 * when the checkbox map points at it.
 */

import { describe, expect, it, vi } from 'vitest';

vi.mock('../../services/taskList.js', () => ({
  taskCheckboxLines: () => [2],
}));

const { toggleCheckbox } = await import('./toggleCheckbox.js');

describe('toggleCheckbox guard', () => {
  it('throws rather than write when the mapped line has no checkbox', () => {
    expect(() => toggleCheckbox('- [ ] a\nplain\n', 0, true)).toThrow(
      /no checkbox/,
    );
  });

  it('toggles when the mapped line has one', () => {
    expect(toggleCheckbox('x\n- [ ] a\n', 0, true)?.result).toBe(
      'x\n- [x] a\n',
    );
  });
});
