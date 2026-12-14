/**
 * The `claude` object of jeeves-server's `/status` and `server_status`: the public host, the marketplace URL and the versions of both plugins the cache would serve now.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { pluginNameSchema } from './common.js';

/** A plugin and the version the instance serves. */
const servedPluginSchema = z.strictObject({
  name: pluginNameSchema,
  version: z.string().min(1),
});

/**
 * The `claude` status object (Claude plugin spec §4.13). Absent when the
 * instance generates nothing (no `publicUrl`, no plugin package).
 */
export const claudeStatusSchema = z.strictObject({
  publicHost: z.string().min(1),
  /** `<publicUrl>/claude/marketplace.json` (server Decision 170). */
  marketplaceUrl: z.url({ protocol: /^https$/ }),
  plugin: servedPluginSchema,
  skills: servedPluginSchema.extend({ name: z.literal('jeeves-skills') }),
});

/** The `claude` status object. */
export type ClaudeStatus = z.infer<typeof claudeStatusSchema>;
