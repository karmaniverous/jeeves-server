import { describe, expect, it } from 'vitest';

import { eventArgument, hookEntries } from '../test/hooksFile.js';
import { REVIEW_HOOKS } from './run.js';

const entries = await hookEntries('jeeves-skills');

/**
 * The matcher of an event's hook.
 *
 * @param event - The event.
 * @returns Its expression.
 */
const matcher = (event: string): RegExp =>
  new RegExp(entries.find((entry) => entry.event === event)?.matcher ?? '');

describe("jeeves-skills' hooks.json", () => {
  it('runs only events review.mjs knows', () => {
    for (const entry of entries) {
      const event = eventArgument(entry, 'review.mjs') ?? '';
      expect(Object.hasOwn(REVIEW_HOOKS, event)).toBe(true);
    }
  });

  it.each([
    ['PostToolUse', 'Bash', true],
    ['PostToolUse', 'Skill', true],
    ['PostToolUse', 'mcp__github__create_pull_request', true],
    ['PostToolUse', 'mcp__github__push_files', false],
    ['PostToolUse', 'Read', false],
    ['PostToolUse', 'mcp__github__get_me', false],
    ['PreToolUse', 'PowerShell', true],
    ['PreToolUse', 'mcp__github__update_pull_request', true],
    ['PreToolUse', 'mcp__github__push_files', true],
    ['PreToolUse', 'mcp__github__create_or_update_file', true],
    ['PreToolUse', 'Skill', false],
  ])('matches %s on %s: %s', (event, tool, matched) => {
    expect(matcher(event).test(tool)).toBe(matched);
  });
});
