import { describe, expect, it } from 'vitest';

import { hookInputs } from '../test/hookInputs.js';
import { toolFlag, toolText } from './toolInput.js';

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

describe('toolFlag', () => {
  it.each([
    [{ dryRun: true }, true],
    [{ dryRun: 'true' }, false],
    [{ dryRun: false }, false],
    [{}, false],
    [null, false],
  ])('reads %j as %j', (toolInput, flag) => {
    expect(
      toolFlag(
        { ...hookInputs.preToolUseGrep, tool_input: toolInput },
        'dryRun',
      ),
    ).toBe(flag);
  });
});
