/**
 * The hooks' instance file (`hooks/instance.json`), written by `generate()`: the instance's plugin name, URL, host, display name, supported server range and corpus description.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { instancePluginNameSchema } from './common.js';

/** The instance file, version 1 (Claude plugin spec §4.13). */
export const instanceFileSchema = z.strictObject({
  /**
   * The file's version, which grows only when the hooks must read it
   * differently.
   */
  v: z.literal(1),
  /** `jeeves-<instance>`; the hooks derive their tool prefixes from it. */
  plugin: instancePluginNameSchema,
  /** The instance's `publicUrl`: HTTPS, no trailing slash, query or fragment (the hooks append paths). */
  publicUrl: z
    .url({ protocol: /^https$/ })
    .regex(/[^/]$/, 'no trailing slash')
    .refine((url) => !/[?#]/.test(url), 'no query or fragment'),
  /**
   * The host of `publicUrl`, without a port. The hooks recognise fetches of the
   * instance by it.
   */
  publicHost: z.string().min(1),
  /** `<branding.name> (<public host>)`. */
  displayName: z.string().min(1),
  /** The package's `jeevesServer` semver range. */
  serverRange: z.string().min(1),
  /** The corpus description, or the generic line (server Decision 184). */
  description: z.string().min(1).max(600),
});

/** The instance file. */
export type InstanceFile = z.infer<typeof instanceFileSchema>;
