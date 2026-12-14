/**
 * The Claude plugin entries of the server catalog (spec 3.20 Design 5, 6; Decision 170): the generated `marketplace.json` and the version-named zips it points at, public and credential-free; the `claude` object of `GET /status`; and the dashboard's Claude and transcript facts for the calling insider (`claudeDashboard`, browser sessions only). Pure.
 *
 * @remarks
 * The plugin package's contracts (`@karmaniverous/jeeves-server-claude/contracts`)
 * are the strict shapes; these describe the same replies for the catalog,
 * and the service's tests check the two agree.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { PUBLIC, route, SESSION_ONLY } from './route.js';

/** A plugin and the version the instance serves. */
const servedPluginSchema = z.object({
  /** The plugin's name. */
  name: z.string(),
  /** `<package version>+<hash 8>`. */
  version: z.string(),
});

/**
 * The `claude` object of `GET /status`: the versions of both plugins the
 * instance serves now. Absent until a first good build (which needs
 * `publicUrl`), and while the plugin package is missing or refused; a later
 * failed build, even for a removed `publicUrl`, keeps the last good one.
 */
export const claudeStatusSchema = z.object({
  /** The instance's public host. */
  publicHost: z.string(),
  /** `<publicUrl>/claude/marketplace.json`. */
  marketplaceUrl: z.string(),
  /** The instance's plugin, `jeeves-<instance>`. */
  plugin: servedPluginSchema,
  /** `jeeves-skills`. */
  skills: servedPluginSchema,
});

/** A marketplace entry: an `archive` source, and no `version`. */
const marketplaceEntrySchema = z.object({
  /** The plugin's name. */
  name: z.string(),
  /** The zip to install. */
  source: z.object({
    /** Always `archive`. */
    source: z.literal('archive'),
    /** The version-named zip's URL. */
    url: z.string(),
    /** The zip's SHA-256, lowercase hex. */
    sha256: z.string(),
  }),
});

/** `claudeMarketplace` response: the instance's Claude Code marketplace. */
export const claudeMarketplaceResponseSchema = z.object({
  /** The instance's plugin name. */
  name: z.string(),
  /** What it serves. */
  description: z.string(),
  /** Who publishes it. */
  owner: z.object({ name: z.string() }),
  /** The instance's plugin, then `jeeves-skills`. */
  plugins: z.array(marketplaceEntrySchema),
});

/** `claudeDashboard` response: what the MCP page's Claude and transcript sections show. */
export const claudeDashboardResponseSchema = z.object({
  /** What is served now, or null while no plugin is. */
  served: claudeStatusSchema
    .extend({
      /** The instance plugin's zip, for claude.ai's upload. */
      pluginUrl: z.string(),
      /** `jeeves-skills`'s zip. */
      skillsUrl: z.string(),
    })
    .nullable()
    .describe(
      'The plugins served now, with both zip URLs, or null while this instance serves no plugin.',
    ),
  /** The last generation error, or why no plugin is served; null after a good build. */
  error: z
    .object({
      /** `missing`, `outOfRange`, `serverOutOfRange`, `NO_INPUTS`, a generator code or `WRITE_FAILED`. */
      code: z.string(),
      /** What went wrong, for the operator: null unless the caller is an admin, since it can name the host's paths. */
      message: z
        .string()
        .nullable()
        .describe(
          "What went wrong, for the operator (it can name the host's paths): null unless the caller is an admin.",
        ),
      /** When (ISO). */
      at: z.string(),
    })
    .nullable()
    .describe(
      'Why the last generation failed (the last good build stays served), or why no plugin is served; null when the last build succeeded.',
    ),
  /** The calling insider's Claude transcripts. */
  transcripts: z
    .object({
      /** `<claude.transcriptRoot>/<insider>/`, or null without `claude.transcriptRoot`. */
      folder: z
        .string()
        .nullable()
        .describe(
          "The browse path of the calling insider's transcript folder, or null when claude.transcriptRoot isn't set.",
        ),
      /** When the newest `claude-transcript` event of the caller ran (ISO), or null. */
      lastAt: z
        .string()
        .nullable()
        .describe(
          "When the calling insider's newest claude-transcript event ran, from the event log (ISO time), or null when none is logged.",
        ),
      /** Whether that run failed. */
      lastFailed: z
        .boolean()
        .describe(
          'Whether filing that newest event failed for good: its command failed and its retries are spent.',
        ),
    })
    .describe(
      "The calling insider's Claude transcripts: their folder, when their newest transcript event ran, and whether filing it failed.",
    ),
});

/** The Claude plugin entries. */
export const CLAUDE_ENTRIES = [
  {
    ...route('claudeMarketplace', 'GET', '/claude/marketplace.json'),
    response: claudeMarketplaceResponseSchema,
    auth: PUBLIC,
    kind: 'read',
  },
  {
    ...route('claudeArchive', 'GET', '/claude/:file'),
    params: z.object({
      file: z
        .string()
        .describe(
          'A zip the marketplace names: jeeves-<instance>-<version>.zip or jeeves-skills-<version>.zip.',
        ),
    }),
    response: z.instanceof(Uint8Array),
    contentType: 'application/zip',
    auth: PUBLIC,
    kind: 'read',
  },
  {
    ...route('claudeDashboard', 'GET', '/api/claude'),
    response: claudeDashboardResponseSchema,
    auth: SESSION_ONLY,
    kind: 'read',
  },
] as const;
