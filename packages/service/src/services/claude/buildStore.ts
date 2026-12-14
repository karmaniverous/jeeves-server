/**
 * The plugin build cache on disk (spec 3.20 Design 5): a `<queue>.claude/` folder beside the event queue holding one folder per build (named by its input digest, with `build.json`, both zips and `marketplace.json`) and `state.json` naming the current and previous builds, so a restart serves the last good one; builds that are neither, and a previous one replaced over a day ago, are deleted. Reads and writes that folder.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import { z } from 'zod';

import { replaceFileSync } from '../../util/replaceFile.js';

/** How long the previous build's zips stay served (ms). */
export const PREVIOUS_BUILD_TTL_MS = 24 * 60 * 60 * 1000;

/** One served plugin: its name, version, zip file and digest. */
const servedSchema = z.object({
  name: z.string().min(1),
  version: z.string().min(1),
  /** The zip's file name in the build folder (and its URL). */
  file: z.string().min(1),
  sha256: z.string().min(1),
});

/** A served plugin. */
export type Served = z.infer<typeof servedSchema>;

/** A build's `build.json`. */
const buildSchema = z.object({
  digest: z.string().min(1),
  generatedAt: z.string(),
  publicUrl: z.string().min(1),
  publicHost: z.string().min(1),
  plugin: servedSchema,
  skills: servedSchema,
});

/** A build, as `build.json` records it. */
export type Build = z.infer<typeof buildSchema>;

/** `state.json`: which builds are served. */
const stateSchema = z.object({
  current: z.string().optional(),
  previous: z.string().optional(),
  /** When the previous build stopped being current (ISO). */
  replacedAt: z.string().optional(),
});

/** Which builds are served. */
export type StoreState = z.infer<typeof stateSchema>;

/** The marketplace file in a build folder. */
export const MARKETPLACE_FILE = 'marketplace.json';

const BUILD_FILE = 'build.json';
const STATE_FILE = 'state.json';

/**
 * The cache folder beside an event queue, named after the queue file as its
 * record-id and retry files are, so two instances whose queues share a
 * folder never share a cache.
 *
 * @param queuePath - The event queue's path.
 * @returns `<queue>.claude`.
 */
export const claudeDirOf = (queuePath: string): string => `${queuePath}.claude`;

/**
 * A JSON file parsed by a schema, or undefined when missing or invalid.
 *
 * @param file - The file.
 * @param schema - Its schema.
 * @returns The value.
 */
function readJson<S extends z.ZodType>(
  file: string,
  schema: S,
): z.output<S> | undefined {
  try {
    const parsed = schema.safeParse(JSON.parse(fs.readFileSync(file, 'utf8')));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A build folder's record, when it is whole: `build.json`, both zips and
 * the marketplace present.
 *
 * @param dir - The cache folder.
 * @param digest - The build's digest.
 * @returns The build, or undefined.
 */
export function readBuild(dir: string, digest: string): Build | undefined {
  const folder = path.join(dir, digest);
  const build = readJson(path.join(folder, BUILD_FILE), buildSchema);
  if (build?.digest !== digest) return undefined;
  const whole = [build.plugin.file, build.skills.file, MARKETPLACE_FILE].every(
    (file) => fs.existsSync(path.join(folder, file)),
  );
  return whole ? build : undefined;
}

/**
 * `state.json`, or an empty state.
 *
 * @param dir - The cache folder.
 * @returns The state.
 */
export const readState = (dir: string): StoreState =>
  readJson(path.join(dir, STATE_FILE), stateSchema) ?? {};

/**
 * Write `state.json`.
 *
 * @param dir - The cache folder.
 * @param state - The state.
 */
export function saveState(dir: string, state: StoreState): void {
  fs.mkdirSync(dir, { recursive: true });
  replaceFileSync(path.join(dir, STATE_FILE), JSON.stringify(state));
}

/**
 * Write a build folder whole, or not at all: into a temporary folder,
 * renamed into place. An existing whole folder of the same digest is kept.
 *
 * @param dir - The cache folder.
 * @param build - Its record.
 * @param files - The zips and the marketplace, by file name.
 */
export function writeBuild(
  dir: string,
  build: Build,
  files: Record<string, Uint8Array | string>,
): void {
  if (readBuild(dir, build.digest)) return;
  const folder = path.join(dir, build.digest);
  const temp = `${folder}.tmp-${String(process.pid)}`;
  fs.rmSync(temp, { recursive: true, force: true });
  fs.mkdirSync(temp, { recursive: true });
  for (const [name, content] of Object.entries(files))
    fs.writeFileSync(path.join(temp, name), content);
  fs.writeFileSync(path.join(temp, BUILD_FILE), JSON.stringify(build));
  fs.rmSync(folder, { recursive: true, force: true });
  fs.renameSync(temp, folder);
}

/**
 * Whether the previous build is still served.
 *
 * @param state - The state.
 * @param now - The time (ms).
 * @returns True within a day of its replacement.
 */
export const previousServed = (
  state: StoreState,
  now: number,
): state is StoreState & { previous: string } =>
  state.previous !== undefined &&
  state.replacedAt !== undefined &&
  now - Date.parse(state.replacedAt) < PREVIOUS_BUILD_TTL_MS;

/**
 * Delete what isn't served: every entry of the cache folder but the current
 * build, the previous one while it is served, and `state.json`.
 *
 * @param dir - The cache folder.
 * @param state - The state.
 * @param now - The time (ms).
 * @returns The state, without a previous build that went.
 */
export function pruneBuilds(
  dir: string,
  state: StoreState,
  now: number,
): StoreState {
  const expired = state.previous !== undefined && !previousServed(state, now);
  const kept: StoreState = expired ? { current: state.current } : state;
  const keep = new Set([STATE_FILE, kept.current, kept.previous]);
  if (fs.existsSync(dir))
    for (const name of fs.readdirSync(dir))
      if (!keep.has(name))
        fs.rmSync(path.join(dir, name), { recursive: true, force: true });
  if (expired) saveState(dir, kept);
  return kept;
}

/**
 * Where a served file of a build is.
 *
 * @param dir - The cache folder.
 * @param build - The build.
 * @param file - The file's name in it.
 * @returns Its path.
 */
export const buildFilePath = (
  dir: string,
  build: Build,
  file: string,
): string => path.join(dir, build.digest, file);
