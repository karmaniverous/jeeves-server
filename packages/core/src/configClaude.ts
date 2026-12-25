/**
 * The `claude` config block (spec 3.20 Design 2): what the instance writes into the Claude plugin it generates and serves (`description`, `privacyPolicyUrl`), the operator's orientation text for the MCP guide (`orientationFile`), where the host's `@karmaniverous/jeeves` and the plugin package are found when not beside the service (`jeevesDir`, `pluginDir`, Decision 185), where the jeeves-tools it offers is found (`toolsDir`, spec 3.22 Design 2), and the drain's root for the dashboard's transcript link (`transcriptRoot`, Decision 172). Every key optional; the block is optional. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { absolutePathSchema } from './configPrintStyles.js';

/** The most characters `claude.description` may have. */
export const CLAUDE_DESCRIPTION_MAX = 600;

/** The `claude` config block. */
export const claudeConfigSchema = z.object({
  /** What the corpus holds, written into the plugin. */
  description: z
    .string()
    .trim()
    .min(1)
    .max(CLAUDE_DESCRIPTION_MAX)
    .optional()
    .describe(
      `What the corpus holds, written into the instance's Claude plugin (at most ${String(CLAUDE_DESCRIPTION_MAX)} characters). Left out: a generic line naming the instance.`,
    ),
  /** The operator's orientation text, served as the MCP guide's **This instance** section. */
  orientationFile: absolutePathSchema('claude.orientationFile')
    .optional()
    .describe(
      "Absolute path of a Markdown file served as the MCP guide's This instance section, read on every call.",
    ),
  /** Written into the instance plugin's manifest. */
  privacyPolicyUrl: z
    .url()
    .optional()
    .describe(
      "Privacy policy URL, written into the instance plugin's manifest.",
    ),
  /** Where `@karmaniverous/jeeves` is found, instead of beside the service. */
  jeevesDir: absolutePathSchema('claude.jeevesDir')
    .optional()
    .describe(
      'Absolute path of the @karmaniverous/jeeves package whose skills the plugin carries, instead of the one installed beside the service.',
    ),
  /** Where the plugin package is loaded from, instead of beside the service. */
  pluginDir: absolutePathSchema('claude.pluginDir')
    .optional()
    .describe(
      'Absolute path of the @karmaniverous/jeeves-server-claude package to load, instead of the one installed beside the service.',
    ),
  /** Where `@karmaniverous/jeeves-tools` is found, instead of beside the service. */
  toolsDir: absolutePathSchema('claude.toolsDir')
    .optional()
    .describe(
      'Absolute path of the @karmaniverous/jeeves-tools package to offer with the jeeves-admin plugin, instead of the one installed beside the service.',
    ),
  /** The drain's root, for the dashboard's link to each insider's transcripts. */
  transcriptRoot: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      "Browse path of the transcript drain's root (e.g. /j/domains/claude), for the dashboard's link to each insider's transcripts.",
    ),
});

/** Inferred `claude` config type. */
export type ClaudeConfig = z.infer<typeof claudeConfigSchema>;
