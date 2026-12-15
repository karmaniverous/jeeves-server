import { describe, expect, it } from 'vitest';

import { clipText, contextOutput, MAX_HOOK_TEXT } from './output.js';

describe('clipText', () => {
  it('keeps text within the cap', () => {
    const text = 'a'.repeat(MAX_HOOK_TEXT);
    expect(clipText(text)).toBe(text);
  });

  it('cuts longer text to the cap, ending in an ellipsis', () => {
    const clipped = clipText('a'.repeat(MAX_HOOK_TEXT + 1));
    expect(clipped).toHaveLength(MAX_HOOK_TEXT);
    expect(clipped.endsWith('…')).toBe(true);
  });
});

describe('contextOutput', () => {
  it('adds context for Claude', () => {
    expect(contextOutput('SessionStart', 'note')).toEqual({
      hookSpecificOutput: {
        hookEventName: 'SessionStart',
        additionalContext: 'note',
      },
    });
  });

  it('adds a message for the user, both clipped', () => {
    const long = 'b'.repeat(MAX_HOOK_TEXT + 5);
    const output = contextOutput('SessionStart', long, long);
    expect(output.systemMessage).toHaveLength(MAX_HOOK_TEXT);
    expect(output.hookSpecificOutput?.additionalContext).toHaveLength(
      MAX_HOOK_TEXT,
    );
  });
});
