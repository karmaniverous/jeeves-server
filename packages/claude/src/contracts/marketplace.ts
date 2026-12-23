/**
 * The `marketplace.json` an instance serves: named after its plugin, listing `jeeves-<instance>` and `jeeves-skills`, each with an `archive` source (a version-named HTTPS zip and its sha256) and no `version`.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import {
  instancePluginNameSchema,
  pluginNameSchema,
  sha256Schema,
  SKILLS_PLUGIN,
} from './common.js';

/** Claude Code's `archive` plugin source: an HTTPS zip and its digest. */
export const archiveSourceSchema = z.strictObject({
  /** Tells Claude Code to download a zip. */
  source: z.literal('archive'),
  /**
   * The zip's address. The version is in its name, so its content never
   * changes.
   */
  url: z.url({ protocol: /^https$/ }),
  /** The zip's digest, which Claude Code checks before installing it. */
  sha256: sha256Schema,
});

/** A marketplace entry: no `version`, which `plugin.json` alone carries. */
export const marketplaceEntrySchema = z.strictObject({
  /** The name in the plugin's own `plugin.json`. */
  name: pluginNameSchema,
  /** What a user sees when choosing a plugin. Optional. */
  description: z.string().min(1).optional(),
  /** Where to get the plugin. */
  source: archiveSourceSchema,
});

/** A marketplace entry. */
export type MarketplaceEntry = z.infer<typeof marketplaceEntrySchema>;

/**
 * The generated `marketplace.json` (Claude plugin spec §4.2, §4.13): named
 * `jeeves-<instance>`, with exactly the instance's plugin and
 * `jeeves-skills`.
 */
export const marketplaceSchema = z
  .strictObject({
    /**
     * The same as the instance plugin's, so a user installs `<name>@<name>`.
     */
    name: instancePluginNameSchema,
    /** What a user sees when choosing a marketplace. */
    description: z.string().min(1),
    /** Who publishes it. */
    owner: z.strictObject({
      /** A display name, not an account. */
      name: z.string().min(1),
    }),
    /** The instance's plugin, then `jeeves-skills`. */
    plugins: z.tuple([marketplaceEntrySchema, marketplaceEntrySchema]),
  })
  .refine(
    ({ name, plugins: [plugin, skills] }) =>
      plugin.name === name && skills.name === SKILLS_PLUGIN,
    'lists the instance plugin (named as the marketplace), then jeeves-skills',
  );

/** The generated marketplace. */
export type Marketplace = z.infer<typeof marketplaceSchema>;
