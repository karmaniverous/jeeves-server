/**
 * Where the hooks' own Node comes from (server Decision 234): the cloud image's Node 24 when it is new enough, else a download of one binary, whose SHA-256 is checked before anything runs it. Runs on an old Node: Node built-ins only. Runs `curl` and `tar`, which take the environment's proxy and certificates; writes under the cache folder.
 *
 * @packageDocumentation
 */

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  rename,
  rm,
  symlink,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';

import { meetsMinimum } from './nodeVersion.js';
import type { HookEnv } from './settings.js';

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

/** What {@link fetchNode} uses. */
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

/** How long one download may take, unpacking it, and a Node saying its version. */
const DOWNLOAD_SECONDS = 13;
const UNPACK_MS = 5000;
const VERSION_MS = 2000;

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
 * What a Node says its version is.
 *
 * @param node - Its path.
 * @param env - The environment.
 * @returns The version, or nothing when it doesn't run.
 */
export const versionOf = (node: string, env: HookEnv): Promise<string> =>
  run(node, ['--version'], env, VERSION_MS).catch(() => '');

/**
 * How the folder of an unfinished download begins. It names the version, as
 * the lock does: a plugin of another release may be fetching another one.
 */
const UNFINISHED = `tmp-v${OWN_NODE_VERSION}-`;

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
  const dir = await mkdtemp(
    join(dirname(dirname(dirname(target))), UNFINISHED),
  );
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
    // Another processor or C library: every hook run in it would fail.
    if ((await versionOf(binary, env)) !== `v${OWN_NODE_VERSION}`)
      throw new Error("the download doesn't run on this machine");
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
export const fetchNode = async (
  target: string,
  env: HookEnv,
  { image, downloads, sha256 }: OwnNodeSources,
): Promise<string | null> => {
  await mkdir(dirname(target), { recursive: true });
  const cache = dirname(dirname(dirname(target)));
  // Left by a hook that was stopped: only this one is at it now.
  for (const name of await readdir(cache))
    if (name.startsWith(UNFINISHED))
      await rm(join(cache, name), { recursive: true, force: true });
  if (meetsMinimum(await versionOf(image, env), OWN_NODE_VERSION)) {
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
