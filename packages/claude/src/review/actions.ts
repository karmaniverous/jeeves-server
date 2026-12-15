/**
 * What a tool call does to pull requests (Claude plugin spec Decision 72): a shell command read by {@link commandActions}, or a GitHub MCP tool matched by the end of its name, whatever server it comes from. Also finds the pull request a call opened in its result. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import {
  commandActions,
  NO_ACTIONS,
  type PullRequestActions,
} from './shell.js';

/** The shell tools, whose input is a command. */
const SHELLS = new Set(['Bash', 'PowerShell']);

/** A GitHub MCP tool that opens a pull request. */
const MCP_CREATE = /^mcp__.+__create_pull_request$/;

/** A GitHub MCP tool that changes a pull request. */
const MCP_UPDATE = /^mcp__.+__update_pull_request$/;

/** A GitHub MCP tool that commits to a branch. */
const MCP_PUSH = /^mcp__.+__(?:push_files|create_or_update_file|delete_file)$/;

/** A shell tool's input. */
const commandInputSchema = z.looseObject({ command: z.string() });

/** A pull request tool's input, as far as `draft` goes. */
const draftInputSchema = z.looseObject({ draft: z.unknown().optional() });

/**
 * What a tool call does.
 *
 * @param tool - The tool's name.
 * @param toolInput - Its input.
 * @returns Its actions; none for a tool the hooks don't read.
 */
export const toolActions = (
  tool: string,
  toolInput: unknown,
): PullRequestActions => {
  if (SHELLS.has(tool)) {
    const parsed = commandInputSchema.safeParse(toolInput);
    return parsed.success ? commandActions(parsed.data.command) : NO_ACTIONS;
  }
  const draft = draftInputSchema.safeParse(toolInput).data?.draft;
  if (MCP_CREATE.test(tool))
    return { ...NO_ACTIONS, creates: true, createsReady: draft !== true };
  if (MCP_UPDATE.test(tool))
    return { ...NO_ACTIONS, marksReady: draft === false };
  return { ...NO_ACTIONS, pushes: MCP_PUSH.test(tool) };
};

/** A pull request's page on GitHub. */
const PULL_URL = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/;

/**
 * The pull request a call opened, from its result: the first pull request
 * page it names (`gh pr create` prints it; the REST and MCP answers carry it
 * as `html_url`).
 *
 * @param toolResponse - The tool's result, any shape.
 * @returns The page, or `null` when the result names none.
 */
export const openedPullRequest = (toolResponse: unknown): string | null => {
  if (toolResponse === undefined) return null;
  const text =
    typeof toolResponse === 'string'
      ? toolResponse
      : JSON.stringify(toolResponse);
  return PULL_URL.exec(text)?.[0] ?? null;
};
