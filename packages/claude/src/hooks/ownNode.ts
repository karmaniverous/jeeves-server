/**
 * The hooks' own Node, for a cloud session whose `node` is too old for them: one copy under the user's cache folder, shared by every Jeeves plugin, so that the environment's `node` stays as it is. Uses the cloud image's Node 24 when it is new enough, else downloads one binary and checks its SHA-256 before anything runs it. Runs on an old Node: Node built-ins only. Runs `curl` and `tar`, which take the environment's proxy and certificates; writes under the cache folder.
 *
 * @packageDocumentation
 */

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import {
  access,
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';

import { meetsMinimum } from './nodeVersion.js';
import type { HookEnv } from './settings.js';
import { withLock } from './state/lock.js';

/** The Node to download. The image's is used from this version on. */
export const OWN_NODE_VERSION = '24.24.0';

/** One place the binary can be downloaded from. */
interface NodeSource {
  url: string;
  /** tar's option for the archive's compression. */
  compression: '--xz' | '--gzip';
  /** The binary's path in the archive. */
  member: string;
}

/** What {@link setUpOwnNode} uses. */
export interface OwnNodeSources {
  /** The Node 24 a cloud image may bring. */
  image: string;
  /** Tried in order. */
  downloads: readonly NodeSource[];
  /** The binary's SHA-256: every download holds the same one. */
  sha256: string;
}

/** Where the hooks' Node comes from. A new version changes every value here. */
export const OWN_NODE_SOURCES: OwnNodeSources = {
  image: '/opt/node24/bin/node',
  downloads: [
    {
      url: `https://nodejs.org/dist/v${OWN_NODE_VERSION}/node-v${OWN_NODE_VERSION}-linux-x64.tar.xz`,
      compression: '--xz',
      member: `node-v${OWN_NODE_VERSION}-linux-x64/bin/node`,
    },
    {
      url: `https://registry.npmjs.org/node-linux-x64/-/node-linux-x64-${OWN_NODE_VERSION}.tgz`,
      compression: '--gzip',
      member: 'package/bin/node',
    },
  ],
  sha256: '33a44002e9325102d5c6b62ded489d780fa5de598991538bc3c83187718ce48f',
};

/** How long one download, and unpacking it, may take. */
const DOWNLOAD_SECONDS = 15;
const UNPACK_MS = 5000;

/**
 * How long a hook waits for another one that is setting the Node up: longer
 * than that takes at worst, and within the hooks' 60 seconds in `hooks.json`.
 */
const WAIT_MS = 45_000;

/** A lock older than this was left by a hook that died: none runs so long. */
const STALE_MS = 60_000;

/**
 * How long a failure stands. The hooks of a session's start run at once: the
 * first says why it failed, and the others don't each try again.
 */
export const FAILURE_STANDS_MS = 60_000;

/**
 * Where the hooks' own Node is, once set up.
 *
 * @param home - The user's home folder.
 * @returns Its path.
 */
export const ownNodePath = (home: string): string =>
  join(home, '.cache', 'jeeves', `node-v${OWN_NODE_VERSION}`, 'bin', 'node');

/**
 * Whether a file is there and may be run.
 *
 * @param path - The file.
 * @returns Whether it is.
 */
export const isRunnable = (path: string): Promise<boolean> =>
  access(path, constants.X_OK).then(
    () => true,
    () => false,
  );

/**
 * Runs a command.
 *
 * @param file - The command.
 * @param args - Its arguments.
 * @param env - Its environment.
 * @param timeout - How long it may take, in milliseconds.
 * @returns What it printed; rejects when it fails.
 */
const run = (
  file: string,
  args: readonly string[],
  env: HookEnv,
  timeout: number,
): Promise<string> =>
  new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { env: { ...env }, timeout, killSignal: 'SIGKILL' },
      (error, stdout, stderr) => {
        if (error === null) resolve(stdout.trim());
        else {
          const said = stderr.trim().split('\n').at(-1) ?? '';
          reject(
            new Error(said === '' ? error.message : said, { cause: error }),
          );
        }
      },
    );
  });

/**
 * Downloads the binary, checked, to its place.
 *
 * @param source - Where from.
 * @param sha256 - What it must be.
 * @param target - Its place.
 * @param env - The environment.
 */
const download = async (
  { url, compression, member }: NodeSource,
  sha256: string,
  target: string,
  env: HookEnv,
): Promise<void> => {
  const dir = await mkdtemp(join(dirname(dirname(dirname(target))), 'tmp-'));
  try {
    const archive = join(dir, 'archive');
    await run(
      'curl',
      [
        ...['--fail', '--silent', '--show-error', '--location'],
        ...['--connect-timeout', '5', '--max-time', String(DOWNLOAD_SECONDS)],
        ...['--output', archive, url],
      ],
      env,
      (DOWNLOAD_SECONDS + 1) * 1000,
    );
    await run(
      'tar',
      [
        // As root, tar would keep the packager's account as the owner, and
        // tools that check who can change their Node refuse that.
        ...['--extract', '--no-same-owner', compression],
        ...['--file', archive, '--directory', dir, member],
      ],
      env,
      UNPACK_MS,
    );
    const binary = join(dir, ...member.split('/'));
    const hash = createHash('sha256');
    await pipeline(createReadStream(binary), hash);
    if (hash.digest('hex') !== sha256)
      throw new Error("the download's checksum is wrong");
    await chmod(binary, 0o755);
    await rename(binary, target);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

/**
 * Puts a Node in its place: the image's, else a download.
 *
 * @param target - Its place.
 * @param env - The environment.
 * @param sources - Where it can come from.
 * @returns `null` when it is there, else why it isn't.
 */
const fetchNode = async (
  target: string,
  env: HookEnv,
  { image, downloads, sha256 }: OwnNodeSources,
): Promise<string | null> => {
  await mkdir(dirname(target), { recursive: true });
  const version = await run(image, ['--version'], env, UNPACK_MS).catch(
    () => '',
  );
  if (meetsMinimum(version, OWN_NODE_VERSION)) {
    // A link that leads nowhere is left when a container is replaced.
    await rm(target, { force: true });
    await symlink(image, target);
    return null;
  }
  const reasons: string[] = [];
  for (const source of downloads)
    try {
      await download(source, sha256, target, env);
      return null;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      reasons.push(`${new URL(source.url).host}: ${reason}`);
    }
  return reasons.join('; ');
};

/**
 * Why another hook's try just failed.
 *
 * @param file - The file it wrote the reason to.
 * @returns The reason, or `null` when none stands.
 */
const standingFailure = async (file: string): Promise<string | null> => {
  try {
    const { mtimeMs } = await stat(file);
    return Date.now() - mtimeMs < FAILURE_STANDS_MS
      ? await readFile(file, 'utf8')
      : null;
  } catch {
    return null;
  }
};

/**
 * Sets the hooks' own Node up, unless it is there. Hooks that start together
 * take turns, so that one does it and the others find it done.
 *
 * @param home - The user's home folder.
 * @param env - The environment.
 * @param sources - Where it can come from.
 * @returns `null` when it is there, else why it isn't.
 */
export const setUpOwnNode = async (
  home: string,
  env: HookEnv,
  sources: OwnNodeSources = OWN_NODE_SOURCES,
): Promise<string | null> => {
  const target = ownNodePath(home);
  if (await isRunnable(target)) return null;
  const folder = dirname(dirname(target));
  const failure = `${folder}.failed`;
  try {
    const locked = await withLock(
      `${folder}.lock`,
      async () => {
        if (await isRunnable(target)) return null;
        const standing = await standingFailure(failure);
        if (standing !== null) return standing;
        const reason = await fetchNode(target, env, sources);
        if (reason !== null) await writeFile(failure, reason);
        return reason;
      },
      { waitMs: WAIT_MS, staleMs: STALE_MS },
    );
    return locked.locked ? locked.value : 'another hook was still at it';
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};
