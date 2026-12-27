/**
 * The generated files that are data, not content: each plugin's `plugin.json`, the instance plugin's `.mcp.json`, and the hooks' instance files (Claude plugin spec §4.2, §4.3, §4.13). Pure.
 *
 * @packageDocumentation
 */

import { ADMIN_PLUGIN, SKILLS_PLUGIN } from '../contracts/common.js';
import {
  type AdminInstanceFile,
  adminInstanceFileSchema,
  type InstanceFile,
  instanceFileSchema,
} from '../contracts/instanceFile.js';
import type { ServerFeatures } from './inputs.js';

/**
 * The oldest Claude Code the plugins declare: the desktop app's bundled
 * Claude Code lagged the terminal's (2.1.337 against 2.1.346 when the
 * features were checked), so the floor allows for it (§4.2, §4.12).
 */
export const CLAUDE_CODE_ENGINE = '>=2.1.337';

/** The licence of the instance's plugin and `jeeves-skills` (SPDX). */
export const LICENSE = 'BSD-3-Clause';

/**
 * Where the hooks of every plugin may fetch a Node of their own, in a cloud
 * session (`hooks/ownNode.ts`). `jeeves-admin`'s install fetches jeeves-tools'
 * dependencies from the second, too.
 */
const NODE_HOSTS = ['nodejs.org', 'registry.npmjs.org'];

/** Every plugin's icon, at the plugin's root. */
export const ICON = 'icon.svg';

/** The instance plugin's settings (§4.3); the hooks apply the defaults. */
export const USER_CONFIG = {
  mcp_key: {
    type: 'string',
    title: 'MCP key',
    description:
      "Your MCP key from the instance's dashboard. Needed only with share_transcripts on.",
    sensitive: true,
  },
  share_transcripts: {
    type: 'boolean',
    title: 'Share transcripts',
    description:
      'Leave it unset, and Claude asks before it saves a conversation. Off: never save from this computer, and never ask. On: save those in transcript_projects with your MCP key, without asking.',
  },
  transcript_projects: {
    type: 'string',
    title: 'Transcript projects',
    description:
      'Absolute project folders, or globs with * and **, whose conversations may be saved, and the only ones to ask about. Empty: Claude asks everywhere.',
    multiple: true,
  },
} as const;

/** What names the instance in its plugins' files. */
interface InstanceNames {
  publicUrl: string;
  publicHost: string;
  brandingName: string;
}

/** What the instance plugin's files are written from. */
export interface InstanceFacts extends InstanceNames {
  plugin: string;
  description: string;
  serverRange: string;
  privacyPolicyUrl?: string;
}

/** What `jeeves-admin`'s files are written from. */
export interface AdminFacts extends InstanceNames {
  tools: AdminInstanceFile['tools'];
}

/**
 * `<branding.name> (<public host>)` (Decisions 24, 65).
 *
 * @param facts - The instance.
 * @returns The display name.
 */
export const displayName = (facts: InstanceNames): string =>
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
  network: { hosts: [facts.publicHost, ...NODE_HOSTS] },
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
  network: { hosts: NODE_HOSTS },
});

/**
 * `jeeves-admin`'s `plugin.json`. It declares no licence: the plugin carries
 * jeeves-tools, which is private.
 *
 * @param facts - The instance, and the jeeves-tools it carries.
 * @param version - The plugin's version, left out for the hash.
 * @returns The manifest.
 */
export const adminManifest = (
  facts: AdminFacts,
  version?: string,
): Record<string, unknown> => ({
  name: ADMIN_PLUGIN,
  displayName: 'Jeeves admin',
  ...(version === undefined ? {} : { version }),
  description: `Administer Jeeves instances and fleets: jeeves-tools ${facts.tools.version} and its skills, from ${displayName(facts)}.`,
  author: { name: facts.brandingName },
  icon: ICON,
  engines: { 'claude-code': CLAUDE_CODE_ENGINE },
  network: { hosts: [facts.publicHost, ...NODE_HOSTS] },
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
 * @param server - What the server can do.
 * @returns The instance file.
 */
export const instanceFile = (
  facts: InstanceFacts,
  { sharing }: ServerFeatures,
): InstanceFile =>
  instanceFileSchema.parse({
    v: 1,
    plugin: facts.plugin,
    publicUrl: facts.publicUrl,
    publicHost: facts.publicHost,
    displayName: displayName(facts),
    serverRange: facts.serverRange,
    description: facts.description,
    ...(sharing ? { sharing } : {}),
  });

/**
 * `jeeves-admin`'s instance file, checked against its contract.
 *
 * @param facts - The instance, and the jeeves-tools it carries.
 * @returns The instance file.
 */
export const adminInstanceFile = (facts: AdminFacts): AdminInstanceFile =>
  adminInstanceFileSchema.parse({
    v: 1,
    plugin: ADMIN_PLUGIN,
    publicUrl: facts.publicUrl,
    publicHost: facts.publicHost,
    displayName: displayName(facts),
    tools: facts.tools,
  });
