/**
 * Reads a plugin's `hooks/hooks.json` as flat entries, one per hook that runs a command, so the tests of both plugins check the same launch contract (Claude plugin spec §4.6). Reads the package's `plugin/` folder. Test support only.
 *
 * @packageDocumentation
 */

import { readFile } from 'node:fs/promises';

import { z } from 'zod';

const hookSchema = z.object({
  type: z.literal('command'),
  if: z.string().optional(),
  command: z.string(),
  args: z.array(z.string()).optional(),
  shell: z.enum(['bash', 'powershell']).optional(),
  async: z.boolean().optional(),
  timeout: z.number().optional(),
  onFailure: z.enum(['continue', 'block']).optional(),
});

/** A hook that calls a tool of a connector: it launches nothing. */
const toolHookSchema = z.object({
  type: z.literal('mcp_tool'),
  if: z.string(),
  server: z.string(),
  tool: z.string(),
  input: z.record(z.string(), z.string()),
  timeout: z.number(),
  onFailure: z.enum(['continue', 'block']),
});

/** A `hooks.json`. */
export const hooksFileSchema = z.object({
  description: z.string(),
  hooks: z.record(
    z.string(),
    z.array(
      z.object({
        matcher: z.string().optional(),
        hooks: z.array(z.union([hookSchema, toolHookSchema])),
      }),
    ),
  ),
});

/** One hook of a `hooks.json` that runs a command, with its event and matcher. */
export type HookEntry = z.infer<typeof hookSchema> & {
  /** The event it runs on. */
  event: string;
  /** Its group's matcher. */
  matcher?: string;
};

/**
 * Reads a plugin's hooks that run a command.
 *
 * @param plugin - The folder under `plugin/` (`instance`, `jeeves-skills`).
 * @returns Its hooks, in file order.
 */
export const hookEntries = async (plugin: string): Promise<HookEntry[]> => {
  const file = hooksFileSchema.parse(
    JSON.parse(
      await readFile(
        new URL(`../../plugin/${plugin}/hooks/hooks.json`, import.meta.url),
        'utf8',
      ),
    ),
  );
  return Object.entries(file.hooks).flatMap(([event, groups]) =>
    groups.flatMap((group) =>
      group.hooks.flatMap((hook) =>
        hook.type === 'command'
          ? [{ event, matcher: group.matcher, ...hook }]
          : [],
      ),
    ),
  );
};

/**
 * The event argument a hook passes its script: the argument after the
 * script's name, which the launcher takes.
 *
 * @param entry - The hook.
 * @param script - The script's name (`jeeves`, `review`).
 * @returns The argument, or `undefined` when the hook runs another script.
 */
export const eventArgument = (
  entry: HookEntry,
  script: string,
): string | undefined =>
  entry.args?.[1] === script ? entry.args[2] : undefined;
