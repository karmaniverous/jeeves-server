/**
 * Building blocks the contract schemas share: the plugin-name pattern, the client claim, ISO timestamps with milliseconds, and byte length. Pure Zod; no I/O.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

/**
 * A generated plugin's name: `jeeves-` and kebab-case segments of lowercase
 * letters and digits (`jeeves-johngalt-id`, `jeeves-skills`).
 */
export const pluginNameSchema = z
  .string()
  .regex(/^jeeves-[a-z0-9]+(?:-[a-z0-9]+)*$/, 'a jeeves-<name> plugin name');

/** A plugin name. */
export type PluginName = z.infer<typeof pluginNameSchema>;

/** The plugin every instance ships beside its own. */
export const SKILLS_PLUGIN = 'jeeves-skills';

/** The plugin that carries jeeves-tools: the same name from every instance that offers it. */
export const ADMIN_PLUGIN = 'jeeves-admin';

/** An instance's own plugin, `jeeves-<instance>`: any plugin name but the two that every instance shares. */
export const instancePluginNameSchema = pluginNameSchema.refine(
  (name) => name !== SKILLS_PLUGIN && name !== ADMIN_PLUGIN,
  'an instance plugin name, not jeeves-skills or jeeves-admin',
);

/**
 * The client a hook or skill names itself as: the plugin and its version.
 * A claim of the sender, which the server copies only in this shape (server
 * Decision 181).
 */
export const clientSchema = z.strictObject({
  /** The plugin that sends. */
  name: pluginNameSchema,
  /** That plugin's version, build hash included. */
  version: z.string().min(1),
});

/** A client claim. */
export type Client = z.infer<typeof clientSchema>;

/**
 * The client the server copies into `identity` (and the drain into the filed
 * envelope): any `{ name: string, version: string }` the body sent (server
 * Decision 181), empty strings included. Looser than {@link clientSchema},
 * which a sender meets. The server decides with this schema itself: it copies
 * the parsed `data` of `copiedClientSchema.safeParse(body.client)` and leaves
 * out a client that fails, one with another key included, so no reader meets
 * a client it would refuse.
 */
export const copiedClientSchema = z.strictObject({
  /** The sender's name for itself: any string, not only a plugin's name. */
  name: z.string(),
  /** The sender's version of itself, which may be empty. */
  version: z.string(),
});

/** A copied client claim. */
export type CopiedClient = z.infer<typeof copiedClientSchema>;

/**
 * An instance's `publicUrl`: HTTPS, with no trailing slash, query or fragment,
 * since the hooks append paths to it.
 */
export const publicUrlSchema = z
  .url({ protocol: /^https$/ })
  .regex(/[^/]$/, 'no trailing slash')
  .refine((url) => !/[?#]/.test(url), 'no query or fragment');

/** An ISO 8601 UTC timestamp with milliseconds (`2026-12-14T05:30:00.000Z`). */
export const isoMillisSchema = z.iso.datetime({ precision: 3 });

/** An ISO 8601 UTC timestamp, any precision. */
export const isoSchema = z.iso.datetime();

/** A SHA-256 digest in lowercase hex, as Node's `digest('hex')` writes it. */
export const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/, 'a sha256');

/**
 * The UTF-8 length of a string in bytes.
 *
 * @param text - The string.
 * @returns Its byte length.
 */
export const utf8Bytes = (text: string): number =>
  new TextEncoder().encode(text).length;

/**
 * What a transcript hook sends with: a key set on the user's machine, a cloud
 * environment's network secret, or a pass (`passSchema`).
 */
export const keyViaSchema = z.enum(['local', 'networkSecret', 'pass']);
