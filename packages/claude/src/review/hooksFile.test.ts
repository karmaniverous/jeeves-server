import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { REVIEW_HOOKS } from './run.js';

const hooksFileSchema = z.object({
  hooks: z.record(
    z.string(),
    z.array(
      z.object({
        matcher: z.string().optional(),
        hooks: z.array(
          z.object({ command: z.string(), onFailure: z.string().optional() }),
        ),
      }),
    ),
  ),
});

const file = hooksFileSchema.parse(
  JSON.parse(
    await readFile(
      new URL('../../plugin/jeeves-skills/hooks/hooks.json', import.meta.url),
      'utf8',
    ),
  ),
);

const entries = Object.entries(file.hooks).flatMap(([event, groups]) =>
  groups.flatMap((group) =>
    group.hooks.map((hook) => ({ event, matcher: group.matcher, ...hook })),
  ),
);

/**
 * The matcher of an event's hook.
 *
 * @param event - The event.
 * @returns Its expression.
 */
const matcher = (event: string): RegExp =>
  new RegExp(entries.find((entry) => entry.event === event)?.matcher ?? '');

describe("jeeves-skills' hooks.json", () => {
  it('lets every hook fail open', () => {
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) expect(entry.onFailure).toBe('continue');
  });

  it('runs only events review.mjs knows', () => {
    for (const entry of entries) {
      const event = /review\.mjs" ([\w-]+)$/.exec(entry.command)?.[1] ?? '';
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
