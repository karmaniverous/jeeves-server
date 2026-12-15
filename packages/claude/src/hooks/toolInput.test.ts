import { describe, expect, it } from 'vitest';

import { hookInputs } from '../test/hookInputs.js';
import { toolText } from './toolInput.js';

describe('toolText', () => {
  it.each([
    [{ command: 'ls' }, 'ls'],
    [{ command: 1 }, ''],
    [{}, ''],
    [null, ''],
    ['ls', ''],
    [undefined, ''],
  ])('reads %j as %j', (toolInput, text) => {
    expect(
      toolText(
        { ...hookInputs.preToolUseGrep, tool_input: toolInput },
        'command',
      ),
    ).toBe(text);
  });
});
