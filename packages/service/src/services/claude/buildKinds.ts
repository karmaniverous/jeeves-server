/**
 * The two kinds of build the instance caches: its own Claude plugins (`jeeves-<instance>` and `jeeves-skills`, with their marketplace; spec 3.20 Design 5), whose files are public, and `jeeves-admin` with the jeeves-tools package file (spec 3.22 Design 3), whose files aren't. For each: the schema of its `build.json`, the files it is whole with, and its cache folder. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

/**
 * A file of a build, by its bare name. `build.json` is read again at start,
 * and whoever may write to the cache folder can change it: a path in it would
 * serve any file of the host.
 */
const fileSchema = z.string().regex(/^[A-Za-z0-9][\w.+-]*$/);

/** A build's digest (hex SHA-256), and nothing else: it names a folder. */
export const digestSchema = z.string().regex(/^[0-9a-f]{64}$/);

/** One served plugin: its name, version, zip file and digest. */
const servedSchema = z.object({
  name: z.string().min(1),
  version: z.string().min(1),
  /** The zip's file name in the build folder (and in its URL). */
  file: fileSchema,
  sha256: z.string().min(1),
});

/** A served plugin. */
export type Served = z.infer<typeof servedSchema>;

/**
 * How `build.json` records a generated plugin.
 *
 * @param plugin - The plugin, as the generator returns it.
 * @returns Its record, its zip named after its version.
 */
export const servedOf = (plugin: Omit<Served, 'file'>): Served => ({
  name: plugin.name,
  version: plugin.version,
  file: `${plugin.name}-${plugin.version}.zip`,
  sha256: plugin.sha256,
});

/** What every build's `build.json` holds. */
const baseSchema = z.object({
  /** The digest of its inputs, and its folder's name. */
  digest: digestSchema,
  generatedAt: z.string(),
  publicUrl: z.string().min(1),
  /** The plugin the instance's name or `jeeves-admin` names. */
  plugin: servedSchema,
});

/** What every build records. */
export type BuildBase = z.infer<typeof baseSchema>;

/** One kind of build. */
export interface BuildKind<B extends BuildBase> {
  /** Its `build.json`. */
  schema: z.ZodType<B>;
  /** The files a whole build has beside `build.json`. */
  filesOf: (build: B) => string[];
}

/** The marketplace file in an instance build's folder. */
export const MARKETPLACE_FILE = 'marketplace.json';

const instanceBuildSchema = baseSchema.extend({
  publicHost: z.string().min(1),
  skills: servedSchema,
});

/** A build of the instance's own plugins. */
export type InstanceBuild = z.infer<typeof instanceBuildSchema>;

/** The instance's own plugins: both zips and the marketplace. */
export const INSTANCE_BUILD: BuildKind<InstanceBuild> = {
  schema: instanceBuildSchema,
  filesOf: (build) => [build.plugin.file, build.skills.file, MARKETPLACE_FILE],
};

const adminBuildSchema = baseSchema.extend({
  /** The jeeves-tools package file. */
  tools: z.object({
    file: fileSchema,
    version: z.string().min(1),
    policyVersion: z.int().nonnegative().optional(),
  }),
});

/** A build of `jeeves-admin`. */
export type AdminBuild = z.infer<typeof adminBuildSchema>;

/** `jeeves-admin`: its zip and the package file it carries. */
export const ADMIN_BUILD: BuildKind<AdminBuild> = {
  schema: adminBuildSchema,
  filesOf: (build) => [build.plugin.file, build.tools.file],
};

/**
 * The public cache folder beside an event queue, named after the queue file
 * as its record-id and retry files are, so two instances whose queues share
 * a folder never share a cache.
 *
 * @param queuePath - The event queue's path.
 * @returns `<queue>.claude`.
 */
export const claudeDirOf = (queuePath: string): string => `${queuePath}.claude`;

/**
 * The cache folder of `jeeves-admin`, apart from the public one.
 *
 * @param queuePath - The event queue's path.
 * @returns `<queue>.claude-admin`.
 */
export const claudeAdminDirOf = (queuePath: string): string =>
  `${queuePath}.claude-admin`;
