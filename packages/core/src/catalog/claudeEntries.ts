/**
 * The Claude plugin entries of the server catalog (spec 3.20 Design 5, Decision 170): the generated `marketplace.json` and the version-named zips it points at, public and credential-free; and the `claude` object of `GET /status`. Pure.
 *
 * @remarks
 * The plugin package's contracts (`@karmaniverous/jeeves-server-claude/contracts`)
 * are the strict shapes; these describe the same replies for the catalog,
 * and the service's tests check the two agree.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { PUBLIC, route } from './route.js';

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
] as const;
