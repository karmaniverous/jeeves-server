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
  source: z.literal('archive'),
  url: z.url({ protocol: /^https$/ }),
  sha256: sha256Schema,
});

/** A marketplace entry: no `version`, which `plugin.json` alone carries. */
export const marketplaceEntrySchema = z.strictObject({
  name: pluginNameSchema,
  description: z.string().min(1).optional(),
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
    name: instancePluginNameSchema,
    description: z.string().min(1),
    owner: z.strictObject({ name: z.string().min(1) }),
    plugins: z.tuple([marketplaceEntrySchema, marketplaceEntrySchema]),
  })
  .refine(
    ({ name, plugins: [plugin, skills] }) =>
      plugin.name === name && skills.name === SKILLS_PLUGIN,
    'lists the instance plugin (named as the marketplace), then jeeves-skills',
  );

/** The generated marketplace. */
export type Marketplace = z.infer<typeof marketplaceSchema>;
