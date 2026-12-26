/**
 * The `PreToolUse` guards (Claude plugin spec §4.6, Decisions 9, 42, 43, 48, 65): the researcher's MCP allow-list, the fetch guard for `WebFetch`, `Bash` and `PowerShell`, and the confirmation before a delete, move or rename. Each acts only on the instance's own host and tools, and decides only on a positive match. Pure.
 *
 * @packageDocumentation
 */

import type { InstanceFile } from '../contracts/instanceFile.js';
import { READ_TOOLS } from '../contracts/readTools.js';
import { commandWords } from './commandWords.js';
import type { HookInput } from './input.js';
import { instanceUrls, isDownload, isSignedLink } from './instanceUrls.js';
import type { PermissionDecision } from './output.js';
import { researcherType } from './searchFirst.js';
import { fill } from './text.js';
import { toolFlag, toolText } from './toolInput.js';
import {
  actsOnTool,
  endAnchored,
  isOwnTool,
  matchesTool,
  toolMention,
  type ToolNameContext,
} from './toolNames.js';

/** A guard's decision. */
export interface GuardDecision {
  decision: PermissionDecision;
  /** Why; none for an allow. */
  reason?: string;
}

/** A server tool's own name at the end of its full name. */
const SERVER_TOOL = /__(server_[a-z_]+)$/;

/**
 * Inside the researcher, allows the instance's read tools and denies every
 * other MCP tool.
 *
 * @param input - The hook input.
 * @param instance - The instance file.
 * @param names - The own-name rule's context.
 * @returns The decision, or `null` outside the researcher or for a tool
 *   that isn't an MCP tool.
 */
export const researcherGuard = (
  input: HookInput,
  instance: InstanceFile,
  names: ToolNameContext,
): GuardDecision | null => {
  const tool = input.tool_name ?? '';
  if (
    input.agent_type !== researcherType(instance) ||
    !tool.startsWith('mcp__')
  )
    return null;
  const own = SERVER_TOOL.exec(tool)?.[1];
  return own !== undefined && actsOnTool(tool, names) && READ_TOOLS.has(own)
    ? { decision: 'allow' }
    : {
        decision: 'deny',
        reason: fill('researcherDenied', { name: instance.displayName }),
      };
};

/** A shell command that fetches with curl or wget. */
const SHELL_FETCH = commandWords(['curl', 'wget']);

/** A PowerShell command that fetches (the cmdlets and their aliases). */
const POWERSHELL_FETCH = commandWords(
  ['invoke-webrequest', 'invoke-restmethod', 'iwr', 'irm', 'curl', 'wget'],
  'i',
);

/**
 * Whether a tool call fetches something from the instance that it should read
 * through the tools: anything but a signed link and, in a shell, which can
 * send the MCP key, a download (server Decision 231).
 *
 * @param input - The hook input.
 * @param instance - The instance file.
 * @returns Whether it fetches such a URL.
 */
const fetchesInstance = (input: HookInput, instance: InstanceFile): boolean => {
  const refused = (text: string, sendsKey: boolean) =>
    instanceUrls(text, instance).some(
      (url) => !isSignedLink(url) && !(sendsKey && isDownload(url)),
    );
  switch (input.tool_name) {
    case 'WebFetch':
      return refused(toolText(input, 'url'), false);
    case 'Bash': {
      const command = toolText(input, 'command');
      return SHELL_FETCH.test(command) && refused(command, true);
    }
    case 'PowerShell': {
      const command = toolText(input, 'command');
      return POWERSHELL_FETCH.test(command) && refused(command, true);
    }
    default:
      return false;
  }
};

/**
 * Denies fetching the instance with `WebFetch`, `curl` or `wget`, or
 * PowerShell's web cmdlets, naming the MCP tool to use instead; a signed
 * download or upload link goes through, and so does a download in a shell. The reason never repeats the
 * command.
 *
 * @param input - The hook input.
 * @param instance - The instance file.
 * @param names - The own-name rule's context.
 * @returns The denial, or `null`.
 */
export const fetchGuard = (
  input: HookInput,
  instance: InstanceFile,
  names: ToolNameContext,
): GuardDecision | null =>
  fetchesInstance(input, instance)
    ? {
        decision: 'deny',
        reason: fill('fetchDenied', {
          name: instance.displayName,
          tool: toolMention('server_file_content', names, instance.displayName),
        }),
      }
    : null;

/** The tools that change where a path is, or remove it. */
const PATH_TOOLS = endAnchored('server_path_(delete|move|rename)');

/**
 * Where a path tool acts: the instance's display name for its own tool;
 * otherwise (a cloud session that hasn't seen its own name) the tool's
 * server, which may be another instance.
 *
 * @param tool - The tool's full name.
 * @param instance - The instance file.
 * @returns The name to show.
 */
const whereActs = (tool: string, instance: InstanceFile): string =>
  isOwnTool(tool, instance.plugin)
    ? instance.displayName
    : `\`${tool.slice('mcp__'.length, tool.lastIndexOf('__server_'))}\``;

/**
 * Asks the user before a delete, move or rename on the instance, naming the
 * path and the effect (Decision 48); a dry run, which changes nothing, goes
 * through.
 *
 * @param input - The hook input.
 * @param instance - The instance file.
 * @param names - The own-name rule's context.
 * @returns The ask, or `null` for another tool or a dry run.
 */
export const pathGuard = (
  input: HookInput,
  instance: InstanceFile,
  names: ToolNameContext,
): GuardDecision | null => {
  const tool = input.tool_name ?? '';
  if (!matchesTool(tool, PATH_TOOLS, names) || toolFlag(input, 'dryRun'))
    return null;
  const path = toolText(input, 'path');
  const name = whereActs(tool, instance);
  const newName = toolText(input, 'name');
  const reason = tool.endsWith('_delete')
    ? fill('pathDelete', { path, name })
    : tool.endsWith('_rename')
      ? fill('pathRename', { path, name, newName })
      : fill('pathMove', {
          path,
          name,
          destination: toolText(input, 'destination'),
          rename: newName === '' ? '' : ` as \`${newName}\``,
        });
  return { decision: 'ask', reason };
};
