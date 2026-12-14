/**
 * The MCP page's Claude and transcript facts (spec 3.20 Design 6; Claude plugin spec Decisions 25, 58, 60): how to install the instance's plugin and `jeeves-skills` on claude.ai (each person, or an organisation Owner once for everyone) and in Claude Code (the marketplace), the user guide's address, a transcript folder's browse link, and a generation error's reason in plain words. Checked against the vendor's documentation on {@link CLAUDE_INSTALL_CHECKED}. Pure.
 */

import type { ServerResponse } from '@karmaniverous/jeeves-server-core';

/** The `claudeDashboard` reply. */
export type ClaudeDashboard = ServerResponse<'claudeDashboard'>;

/** When the claude.ai steps were last checked against the vendor's docs. */
export const CLAUDE_INSTALL_CHECKED = '2026-12-14';

/** claude.ai's documentation on an organisation's plugins. */
export const CLAUDE_ORG_PLUGINS_DOCS =
  'https://support.claude.com/en/articles/13837433-manage-plugins-for-your-organization';

/** The plugin's user guide. */
export const CLAUDE_USER_GUIDE =
  'https://github.com/karmaniverous/jeeves-server/blob/main/packages/claude/guides/user-guide.md';

/**
 * Claude Code's commands for the instance's marketplace.
 *
 * @param marketplaceUrl - The marketplace's URL.
 * @param plugin - The instance's plugin name.
 * @param skills - `jeeves-skills`'s name.
 * @returns The commands, one per line.
 */
export const claudeCodeInstallCommands = (
  marketplaceUrl: string,
  plugin: string,
  skills: string,
): string =>
  [
    `/plugin marketplace add ${marketplaceUrl}`,
    `/plugin install ${plugin}@${plugin}`,
    `/plugin install ${skills}@${plugin}`,
  ].join('\n');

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
