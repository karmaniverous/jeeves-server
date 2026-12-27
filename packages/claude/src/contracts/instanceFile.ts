/**
 * The hooks' instance files (`hooks/instance.json`), written by the generators: the instance's plugin name, URL, host and display name, with the supported server range and corpus description (the instance's plugin) or the jeeves-tools it carries (`jeeves-admin`).
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import {
  ADMIN_PLUGIN,
  instancePluginNameSchema,
  pluginNameSchema,
  publicUrlSchema,
} from './common.js';

/** What both plugins' instance files say. */
const instanceBaseSchema = z.strictObject({
  /**
   * The file's version, which grows only when the hooks must read it
   * differently.
   */
  v: z.literal(1),
  /** The plugin's name. */
  plugin: pluginNameSchema,
  /** The instance's `publicUrl`: HTTPS, no trailing slash, query or fragment (the hooks append paths). */
  publicUrl: publicUrlSchema,
  /**
   * The host of `publicUrl`, without a port. The hooks recognise fetches of the
   * instance by it.
   */
  publicHost: z.string().min(1),
  /** `<branding.name> (<public host>)`. */
  displayName: z.string().min(1),
});

/** The instance plugin's instance file, version 1 (Claude plugin spec §4.13). */
export const instanceFileSchema = instanceBaseSchema.extend({
  /** `jeeves-<instance>`; the hooks derive their tool prefixes from it. */
  plugin: instancePluginNameSchema,
  /** The package's `jeevesServer` semver range. */
  serverRange: z.string().min(1),
  /** The corpus description, or the generic line (server Decision 184). */
  description: z.string().min(1).max(600),
  /**
   * Present when the server has `server_sharing`. Without it the hooks ask for
   * nothing, and send only with a key.
   */
  sharing: z.literal(true).optional(),
});

/** The instance file. */
export type InstanceFile = z.infer<typeof instanceFileSchema>;

/** `jeeves-admin`'s instance file, version 1 (server spec 3.22 Design 10). */
export const adminInstanceFileSchema = instanceBaseSchema.extend({
  /** The same from every instance. */
  plugin: z.literal(ADMIN_PLUGIN),
  /** The jeeves-tools the plugin carries. */
  tools: z.strictObject({
    /** Its version, which the start hook looks for. */
    version: z.string().min(1),
    /** Its npm package file's name, in the plugin's `tools/`. */
    file: z.string().regex(/^[\w.+-]+\.tgz$/, 'a .tgz file name'),
    /** The version of its operator policies, when its package says one. */
    policyVersion: z.int().nonnegative().optional(),
  }),
});

/** `jeeves-admin`'s instance file. */
export type AdminInstanceFile = z.infer<typeof adminInstanceFileSchema>;
