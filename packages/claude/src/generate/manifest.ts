/**
 * The generated files that are data, not content: both plugins' `plugin.json`, the instance plugin's `.mcp.json` and its hooks' instance file (Claude plugin spec §4.2, §4.3, §4.13). Pure.
 *
 * @packageDocumentation
 */

import { SKILLS_PLUGIN } from '../contracts/common.js';
import {
  type InstanceFile,
  instanceFileSchema,
} from '../contracts/instanceFile.js';

/**
 * The oldest Claude Code the plugins declare: the desktop app's bundled
 * Claude Code lagged the terminal's (2.1.337 against 2.1.346 when the
 * features were checked), so the floor allows for it (§4.2, §4.12).
 */
export const CLAUDE_CODE_ENGINE = '>=2.1.337';

/** Both plugins' licence (SPDX). */
export const LICENSE = 'BSD-3-Clause';

/** Both plugins' icon, at the plugin's root. */
export const ICON = 'icon.svg';

/** The instance plugin's settings (§4.3); the hooks apply the defaults. */
export const USER_CONFIG = {
  mcp_key: {
    type: 'string',
    title: 'MCP key',
    description:
      "Your MCP key from the instance's dashboard. Signs transcript events; needed only with share_transcripts.",
    sensitive: true,
  },
  share_transcripts: {
    type: 'boolean',
    title: 'Share transcripts',
    description:
      'Ship the logs of sessions in transcript_projects to the instance.',
    default: false,
  },
  transcript_projects: {
    type: 'string',
    title: 'Transcript projects',
    description:
      'Absolute project folders, or globs with * and **, whose sessions may be shipped. Empty means none.',
    multiple: true,
  },
} as const;

/** What the instance plugin's files are written from. */
export interface InstanceFacts {
  plugin: string;
  publicUrl: string;
  publicHost: string;
  brandingName: string;
  description: string;
  serverRange: string;
  privacyPolicyUrl?: string;
}

/**
 * `<branding.name> (<public host>)` (Decisions 24, 65).
 *
 * @param facts - The instance.
 * @returns The display name.
 */
export const displayName = (facts: InstanceFacts): string =>
  `${facts.brandingName} (${facts.publicHost})`;

/**
 * The instance plugin's `plugin.json`, without `version` when none is given
 * (the tree's hash leaves it out, Decision 44).
 *
 * @param facts - The instance.
 * @param version - The plugin's version.
 * @returns The manifest.
 */
export const instanceManifest = (
  facts: InstanceFacts,
  version?: string,
): Record<string, unknown> => ({
  name: facts.plugin,
  displayName: displayName(facts),
  ...(version === undefined ? {} : { version }),
  description: `Jeeves for Claude: the MCP server of ${displayName(facts)} and its read-only researcher.`,
  author: { name: facts.brandingName },
  license: LICENSE,
  icon: ICON,
  ...(facts.privacyPolicyUrl === undefined
    ? {}
    : { privacyPolicyUrl: facts.privacyPolicyUrl }),
  engines: { 'claude-code': CLAUDE_CODE_ENGINE },
  network: { hosts: [facts.publicHost] },
  userConfig: USER_CONFIG,
});

/**
 * `jeeves-skills`' `plugin.json`: nothing that differs by instance
 * (Decision 66).
 *
 * @param version - The plugin's version, left out for the hash.
 * @returns The manifest.
 */
export const skillsManifest = (version?: string): Record<string, unknown> => ({
  name: SKILLS_PLUGIN,
  displayName: 'Jeeves skills',
  ...(version === undefined ? {} : { version }),
  description:
    'Skills for working with Jeeves: the corpus gateway, status, records, cloud setup, and engineering and spec practice; and hooks that hold pull requests to the PR review skill.',
  author: { name: 'Jeeves' },
  license: LICENSE,
  icon: ICON,
  engines: { 'claude-code': CLAUDE_CODE_ENGINE },
});

/**
 * `.mcp.json`: one HTTP server keyed by the plugin's name, no headers
 * (Decisions 8, 59).
 *
 * @param facts - The instance.
 * @returns The file's value.
 */
export const mcpConfig = (facts: InstanceFacts): Record<string, unknown> => ({
  mcpServers: {
    [facts.plugin]: { type: 'http', url: `${facts.publicUrl}/mcp` },
  },
});

/**
 * The hooks' instance file, checked against its contract.
 *
 * @param facts - The instance, already checked by the inputs' rules.
 * @returns The instance file.
 */
export const instanceFile = (facts: InstanceFacts): InstanceFile =>
  instanceFileSchema.parse({
    v: 1,
    plugin: facts.plugin,
    publicUrl: facts.publicUrl,
    publicHost: facts.publicHost,
    displayName: displayName(facts),
    serverRange: facts.serverRange,
    description: facts.description,
  });
