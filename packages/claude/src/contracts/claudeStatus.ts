/**
 * The `claude` object of jeeves-server's `/status` and `server_status`: the public host, the marketplace URL and the versions of the plugins the cache would serve now.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import {
  ADMIN_PLUGIN,
  instancePluginNameSchema,
  pluginNameSchema,
  SKILLS_PLUGIN,
} from './common.js';

/** A plugin and the version the instance serves. */
const servedPluginSchema = z.strictObject({
  name: pluginNameSchema,
  /**
   * `<package version>+<hash>`: it changes whenever the plugin's content does.
   */
  version: z.string().min(1),
});

/**
 * The `claude` status object (Claude plugin spec §4.13). Absent when the
 * instance generates nothing (no `publicUrl`, no plugin package).
 */
export const claudeStatusSchema = z.strictObject({
  /** The host in the instance's public URL, without a port. */
  publicHost: z.string().min(1),
  /** `<publicUrl>/claude/marketplace.json` (server Decision 170). */
  marketplaceUrl: z.url({ protocol: /^https$/ }),
  /** The instance's own plugin. */
  plugin: servedPluginSchema.extend({
    /** `jeeves-<instance>`. */
    name: instancePluginNameSchema,
  }),
  /** The plugin every instance serves beside its own. */
  skills: servedPluginSchema.extend({
    /** The same on every instance. */
    name: z.literal(SKILLS_PLUGIN),
  }),
  /** The plugin that carries jeeves-tools; only where the instance offers it. */
  admin: servedPluginSchema
    .extend({
      /** The same on every instance. */
      name: z.literal(ADMIN_PLUGIN),
      /** The jeeves-tools it carries. */
      tools: z.strictObject({
        /** Its version. */
        version: z.string().min(1),
        /** The version of its operator policies, when its package says one. */
        policyVersion: z.int().nonnegative().optional(),
      }),
    })
    .optional(),
});

/** The `claude` status object. */
export type ClaudeStatus = z.infer<typeof claudeStatusSchema>;
