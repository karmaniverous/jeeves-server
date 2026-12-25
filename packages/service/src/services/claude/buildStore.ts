/**
 * A build cache on disk (spec 3.20 Design 5; spec 3.22 Design 3): a folder beside the event queue holding one folder per build (named by its input digest, with `build.json` and the kind's files, `buildKinds.ts`) and `state.json` naming the current and previous builds, so a restart serves the last good one; builds that are neither, and a previous one replaced over a day ago, are deleted. Reads and writes that folder.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import { z } from 'zod';

import { replaceFileSync } from '../../util/replaceFile.js';
import { type BuildBase, type BuildKind, digestSchema } from './buildKinds.js';

/** How long the previous build's files stay served (ms). */
export const PREVIOUS_BUILD_TTL_MS = 24 * 60 * 60 * 1000;

/** `state.json`: which builds are served. */
const stateSchema = z.object({
  current: digestSchema.optional(),
  previous: digestSchema.optional(),
  /** When the previous build stopped being current (ISO). */
  replacedAt: z.string().optional(),
});

/** Which builds are served. */
export type StoreState = z.infer<typeof stateSchema>;

const BUILD_FILE = 'build.json';
const STATE_FILE = 'state.json';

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
 * A build folder's record, when it is whole: `build.json` and every file
 * of its kind present.
 *
 * @param dir - The cache folder.
 * @param digest - The build's digest.
 * @param kind - The kind of build.
 * @returns The build, or undefined.
 */
export function readBuild<B extends BuildBase>(
  dir: string,
  digest: string,
  kind: BuildKind<B>,
): B | undefined {
  const folder = path.join(dir, digest);
  const build = readJson(path.join(folder, BUILD_FILE), kind.schema);
  if (build?.digest !== digest) return undefined;
  const whole = kind
    .filesOf(build)
    .every((file) => fs.existsSync(path.join(folder, file)));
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
 * @param files - Its files, by name.
 * @param kind - The kind of build.
 */
export function writeBuild<B extends BuildBase>(
  dir: string,
  build: B,
  files: Record<string, Uint8Array | string>,
  kind: BuildKind<B>,
): void {
  if (readBuild(dir, build.digest, kind)) return;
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
  build: BuildBase,
  file: string,
): string => path.join(dir, build.digest, file);
