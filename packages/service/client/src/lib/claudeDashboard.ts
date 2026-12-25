/**
 * The Connect page's Claude and transcript facts (spec 3.20 Design 6; Claude plugin spec Decisions 25, 58, 60, 74, 75): the vendor's pages the setup steps follow, Claude Code's commands for the instance's marketplace, the instance's `/mcp` address for a connector added by hand, a download's file name, the user guide's address, a transcript folder's browse link, and a generation error's reason in plain words, `jeeves-admin`'s too. Checked against the vendor's documentation on {@link CLAUDE_INSTALL_CHECKED}. Pure.
 */

import type { ServerResponse } from '@karmaniverous/jeeves-server-core';

/** The `claudeDashboard` reply. */
export type ClaudeDashboard = ServerResponse<'claudeDashboard'>;

/** When the claude.ai steps were last checked against the vendor's docs. */
export const CLAUDE_INSTALL_CHECKED = '2026-12-16';

/** claude.ai's documentation on an organisation's plugins. */
export const CLAUDE_ORG_PLUGINS_DOCS =
  'https://support.claude.com/en/articles/13837433-manage-plugins-for-your-organization';

/** claude.ai's documentation on a plugin's connectors. */
export const CLAUDE_BUNDLED_CONNECTORS_DOCS =
  'https://claude.com/docs/plugins/overview#bundled-connectors';

/** claude.ai's documentation on adding a connector by its URL. */
export const CLAUDE_CONNECTOR_DOCS =
  'https://claude.com/docs/connectors/custom/add-unlisted';

/** Claude Code's documentation on cloud environments. */
export const CLAUDE_CLOUD_ENV_DOCS =
  'https://code.claude.com/docs/en/cloud-environments';

/** The plugin's user guide. */
export const CLAUDE_USER_GUIDE =
  'https://github.com/karmaniverous/jeeves-server/blob/main/packages/claude/guides/user-guide.md';

/** Where Claude Code's plugin commands are typed: in a session, or in the shell. */
export type ClaudeCodeWhere = 'session' | 'shell';

/** The plugin command for each place. */
const PLUGIN_COMMAND: Record<ClaudeCodeWhere, string> = {
  session: '/plugin',
  shell: 'claude plugin',
};

/**
 * Claude Code's commands for the instance's marketplace, in a session or in the shell. The marketplace is named after the instance's plugin.
 *
 * @param where - In a session (`/plugin`) or in the shell (`claude plugin`).
 * @param marketplaceUrl - The marketplace's URL.
 * @param plugin - The instance's plugin name.
 * @param skills - `jeeves-skills`'s name.
 * @returns The commands, one per line.
 */
export const claudeCodeInstallCommands = (
  where: ClaudeCodeWhere,
  marketplaceUrl: string,
  plugin: string,
  skills: string,
): string =>
  [
    `${PLUGIN_COMMAND[where]} marketplace add ${marketplaceUrl}`,
    `${PLUGIN_COMMAND[where]} install ${plugin}@${plugin}`,
    `${PLUGIN_COMMAND[where]} install ${skills}@${plugin}`,
  ].join('\n');

/** The path the instance serves its marketplace at, below its public URL. */
const MARKETPLACE_PATH = '/claude/marketplace.json';

/**
 * The instance's MCP address, for a connector added by hand: its public URL (the marketplace's URL without the marketplace's path) with `/mcp`.
 *
 * @param marketplaceUrl - The marketplace's URL.
 * @returns `<publicUrl>/mcp`.
 */
export const instanceMcpUrl = (marketplaceUrl: string): string =>
  `${
    marketplaceUrl.endsWith(MARKETPLACE_PATH)
      ? marketplaceUrl.slice(0, -MARKETPLACE_PATH.length)
      : new URL(marketplaceUrl).origin
  }/mcp`;

/**
 * A download's file name: the last segment of its URL, decoded.
 *
 * @param url - The download's URL.
 * @returns The file name, such as `jeeves-skills-0.3.0+b01aadea.zip`.
 */
export const downloadName = (url: string): string =>
  decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '');

/**
 * The app's link to a browse path.
 *
 * @param browsePath - A browse path, with or without its leading slash.
 * @returns `/browse/<path>`, each segment encoded.
 */
export const browseLink = (browsePath: string): string =>
  `/browse/${browsePath
    .replace(/^\/+/, '')
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;

/** Why no plugin is served, for each refusal code. */
const REFUSALS: Record<string, string> = {
  missing: 'The plugin package is not installed on this server.',
  outOfRange: "The installed plugin package is outside this server's range.",
  serverOutOfRange:
    "The installed plugin package doesn't support this server's version.",
};

/**
 * A generation error's headline: why no plugin is served, or that the last
 * build failed while the previous one stays served.
 *
 * @param code - The error's code.
 * @param served - Whether a build is served.
 * @returns The headline.
 */
export const errorHeadline = (code: string, served: boolean): string =>
  REFUSALS[code] ??
  (served
    ? 'The last generation failed, so the plugin served is the previous build.'
    : 'The plugin could not be generated.');

/**
 * A `jeeves-admin` error's headline, for administrators.
 *
 * @param served - Whether a build is offered.
 * @returns The headline.
 */
export const adminErrorHeadline = (served: boolean): string =>
  served
    ? 'The last build of jeeves-admin failed, so the one offered is the previous build.'
    : 'jeeves-tools is not offered.';
