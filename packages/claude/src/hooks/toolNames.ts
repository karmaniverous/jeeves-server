/**
 * MCP tool names: the plugin's own prefixes, end-anchored matching, and the own-name rule (Claude plugin spec §4.6): a hook acts on its own instance's Jeeves tools, and in a cloud session, until it has seen its own name, on any Jeeves tool. Pure.
 *
 * The rule rests on the tool's name alone. The hook input's `mcp_server` (on `PreToolUse` and `PostToolUse` only) can't replace it: its `name` isn't reliable, and its `source` says only whether the server is a plugin's or a connector, not whose.
 *
 * @packageDocumentation
 */

/**
 * A Jeeves server tool under any MCP server: `mcp__<server>__server_<tool>`.
 * Another server with a tool named `server_<something>` matches too; the
 * own-name rule below narrows it to this instance's tools wherever their
 * name is known, and only a cloud session that hasn't seen it acts on any.
 */
const JEEVES_TOOL = /^mcp__.+__server_[a-z_]+$/;

/** What the own-name rule needs to know. */
export interface ToolNameContext {
  /** The instance's plugin name, `jeeves-<instance>`. */
  plugin: string;
  /** A cloud session. */
  remote: boolean;
  /** A tool under the plugin's own name was seen this session. */
  ownNameSeen: boolean;
}

/**
 * The plugin's tool prefixes.
 *
 * @param plugin - The plugin's name.
 * @returns `local` for its own MCP server in Claude Code, `connector` for a
 *   claude.ai connector of the same name.
 */
export const toolPrefixes = (
  plugin: string,
): { local: string; connector: string } => ({
  local: `mcp__plugin_${plugin}_${plugin}__`,
  connector: `mcp__${plugin}__`,
});

/**
 * Whether a tool is one of this instance's Jeeves tools by its own name.
 *
 * @param name - The tool's full name.
 * @param plugin - The plugin's name.
 * @returns `true` under either of the plugin's prefixes.
 */
export const isOwnTool = (name: string, plugin: string): boolean => {
  const { local, connector } = toolPrefixes(plugin);
  return (
    JEEVES_TOOL.test(name) &&
    (name.startsWith(local) || name.startsWith(connector))
  );
};

/**
 * Whether a hook acts on a tool: its own instance's Jeeves tool, or, in a
 * cloud session that hasn't seen its own name yet, any Jeeves tool.
 *
 * @param name - The tool's full name.
 * @param context - The plugin, the surface and `ownNameSeen`.
 * @returns Whether to act.
 */
export const actsOnTool = (name: string, context: ToolNameContext): boolean =>
  isOwnTool(name, context.plugin) ||
  (context.remote && !context.ownNameSeen && JEEVES_TOOL.test(name));

/**
 * An end-anchored matcher for a server tool, whatever its prefix.
 *
 * @param tool - The tool's name, or an alternation of names, after `__`
 *   (`server_search`, `server_path_(delete|move|rename)`).
 * @returns The expression, also usable as a `hooks.json` matcher.
 */
export const endAnchored = (tool: string): RegExp => new RegExp(`__${tool}$`);

/**
 * Whether a tool matches and the hook acts on it.
 *
 * @param name - The tool's full name.
 * @param matcher - An {@link endAnchored} expression.
 * @param context - The plugin, the surface and `ownNameSeen`.
 * @returns Both.
 */
export const matchesTool = (
  name: string,
  matcher: RegExp,
  context: ToolNameContext,
): boolean => matcher.test(name) && actsOnTool(name, context);

/**
 * The full name to give Claude for one of this instance's tools.
 *
 * @param tool - The bare tool name (`server_search`).
 * @param context - The plugin, the surface and `ownNameSeen`.
 * @returns The local name, or in a cloud session the connector's name once
 *   seen; `null` while a cloud session hasn't seen it.
 */
export const ownToolName = (
  tool: string,
  context: ToolNameContext,
): string | null => {
  const { local, connector } = toolPrefixes(context.plugin);
  if (!context.remote) return `${local}${tool}`;
  return context.ownNameSeen ? `${connector}${tool}` : null;
};

/**
 * How a hook's text names one of the instance's tools: its full name in
 * backticks where it is known, otherwise the bare tool on the instance's
 * display name, which the server's MCP instructions use too (§4.6).
 *
 * @param tool - The tool, as `server_search`.
 * @param context - The plugin, the surface and what the session has seen.
 * @param displayName - `<branding.name> (<public host>)`.
 * @returns The mention.
 */
export const toolMention = (
  tool: string,
  context: ToolNameContext,
  displayName: string,
): string => {
  const full = ownToolName(tool, context);
  return full === null ? `\`${tool}\` on ${displayName}` : `\`${full}\``;
};
