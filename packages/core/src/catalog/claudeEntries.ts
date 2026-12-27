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

import { access, PUBLIC, route, SESSION_ONLY } from './route.js';
import { adminDashboardSchema, adminStatusSchema } from './toolsEntries.js';
import { sharingSettingsSchema } from './transcriptSchemas.js';

/** A plugin and the version the instance serves. */
const servedPluginSchema = z.object({
  /** The plugin's name. */
  name: z.string(),
  /** `<package version>+<hash 8>`. */
  version: z.string(),
});

/**
 * The `claude` object of `GET /status`: the versions of the plugins the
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
  /**
   * `jeeves-admin`, the plugin that carries jeeves-tools.
   * Present only while the instance offers it; it gives no access to it.
   */
  admin: adminStatusSchema
    .optional()
    .describe(
      'jeeves-admin, the plugin that carries jeeves-tools, and the jeeves-tools version in it. Present only while this instance offers it.',
    ),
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
  owner: z.object({
    /** The publisher's display name. */
    name: z.string(),
  }),
  /** The instance's plugin, then `jeeves-skills`. */
  plugins: z.array(marketplaceEntrySchema),
});

/** `claudeDashboard` response: what the Connect page's Claude and transcript sections show. */
export const claudeDashboardResponseSchema = z.object({
  /** What is served now, or null while no plugin is. */
  served: claudeStatusSchema
    // In `admin` below instead, for the callers who may have it.
    .omit({ admin: true })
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
      /** `missing`, `serverOutOfRange`, `NO_INPUTS`, a generator code or `WRITE_FAILED`. */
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
  /** jeeves-admin and jeeves-tools (callers with access to them only). */
  admin: adminDashboardSchema
    .optional()
    .describe(
      "jeeves-admin and the jeeves-tools it carries. Only for a caller whose scopes allow /jeeves-tools, and only while the instance offers them or, for an admin, can't.",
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
  /** Whether the calling insider's transcripts are kept, or null when the settings can't be read. */
  transcriptSharing: sharingSettingsSchema
    .nullable()
    .describe(
      "The calling insider's settings for keeping their Claude transcripts here, which transcriptSetting changes, or null when the file that holds them can't be read.",
    ),
  /** The settings the config file still holds that no longer do anything (admins only). */
  deprecatedSettings: z
    .array(
      z.object({
        /** Its dotted path in the config file, such as `mcp.scopes`. */
        key: z.string(),
        /** Why it is ignored. */
        reason: z.string(),
      }),
    )
    .optional()
    .describe(
      "The settings this server's config file still holds that are ignored, each with the reason; only for an admin, and only when there are any.",
    ),
  /** Why the config file can't be loaded (admins only). */
  configError: z
    .object({
      /** What is wrong with the file. */
      message: z.string(),
      /** When loading it failed (ISO). */
      at: z.string(),
    })
    .optional()
    .describe(
      "Why this server's config file, as it is now, can't be loaded: the running server keeps its earlier settings, and wouldn't start again. Only for an admin, and only while it is so.",
    ),
});

/** The Claude plugin entries. */
export const CLAUDE_ENTRIES = [
  {
    ...route('claudeMarketplace', 'GET', '/claude/marketplace.json'),
    /**
     * The marketplace file itself, as Claude Code reads it. 404 while the
     * instance serves no plugin.
     */
    response: claudeMarketplaceResponseSchema,
    ...access(PUBLIC, 'read'),
  },
  {
    ...route('claudeArchive', 'GET', '/claude/:file'),
    /** Which zip. */
    params: z.object({
      /**
       * `jeeves-<instance>-<version>.zip` or `jeeves-skills-<version>.zip`,
       * exactly as the marketplace's `url` ends. The previous build's names
       * keep working for a day.
       */
      file: z
        .string()
        .describe(
          'A zip the marketplace names: jeeves-<instance>-<version>.zip or jeeves-skills-<version>.zip.',
        ),
    }),
    /** The zip's bytes, never changed for a given name. */
    response: z.instanceof(Uint8Array),
    /** Always a zip. */
    contentType: 'application/zip',
    ...access(PUBLIC, 'read'),
  },
  {
    ...route('claudeDashboard', 'GET', '/api/claude'),
    /** What the Connect page shows about Claude, for the calling insider only. */
    response: claudeDashboardResponseSchema,
    ...access(SESSION_ONLY, 'read'),
  },
] as const;
