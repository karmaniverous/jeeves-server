import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  rm,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  OWN_NODE_SOURCES,
  OWN_NODE_VERSION,
  type OwnNodeSources,
} from './nodeSource.js';
import { FAILURE_STANDS_MS, ownNodePath, setUpOwnNode } from './ownNode.js';

/** What the stand-in archives hold as `bin/node`. */
const BINARY = `#!/bin/sh
echo v${OWN_NODE_VERSION}
`;

// Only a cloud session's Linux container sets one up; Windows has neither the
// shell of the stand-in commands nor links.
describe.skipIf(process.platform === 'win32')('setUpOwnNode', () => {
  let dir: string;
  let env: Record<string, string>;
  let sources: OwnNodeSources;

  /** Writes a command. */
  const command = async (path: string, body: string): Promise<string> => {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, `#!/bin/sh\n${body}\n`);
    await chmod(path, 0o755);
    return path;
  };

  /** Packs the stand-in binary for each host. */
  const serve = async (): Promise<void> => {
    await chmod(join(dir, 'pkg', 'bin', 'node'), 0o755);
    for (const [host, flag] of [
      ['one.test', '--xz'],
      ['two.test', '--gzip'],
    ])
      execFileSync('tar', [
        ...['--create', flag, '--file', join(dir, 'served', host)],
        ...['--directory', dir, 'pkg/bin/node'],
      ]);
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'jeeves-own-node-'));
    await mkdir(join(dir, 'pkg', 'bin'), { recursive: true });
    await writeFile(join(dir, 'pkg', 'bin', 'node'), BINARY);
    await mkdir(join(dir, 'served'));
    await serve();
    // Downloads what `served/` holds for the URL's host, and counts.
    await command(
      join(dir, 'bin', 'curl'),
      `echo "$@" >> "${dir}/downloads"
while [ $# -gt 1 ]; do [ "$1" = --output ] && out=$2; shift; done
host=\${1#https://}; host=\${host%%/*}
sleep 0.1
cp "${dir}/served/$host" "$out" 2>/dev/null || { echo "curl: no $host" >&2; exit 22; }`,
    );
    env = { PATH: `${join(dir, 'bin')}:${process.env.PATH ?? ''}` };
    sources = {
      image: join(dir, 'image-node'),
      downloads: [
        {
          url: 'https://one.test/node.tar.xz',
          compression: '--xz',
          member: 'pkg/bin/node',
        },
        {
          url: 'https://two.test/node.tgz',
          compression: '--gzip',
          member: 'pkg/bin/node',
        },
      ],
      sha256: createHash('sha256').update(BINARY).digest('hex'),
    };
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  const setUp = (): Promise<string | null> => setUpOwnNode(dir, env, sources);
  const downloads = async (): Promise<string[]> =>
    existsSync(join(dir, 'downloads'))
      ? (await readFile(join(dir, 'downloads'), 'utf8')).trim().split('\n')
      : [];

  it("uses the image's Node when it is new enough, and downloads nothing", async () => {
    await command(sources.image, `echo v${OWN_NODE_VERSION}`);
    expect(await setUp()).toBeNull();
    expect(await readlink(ownNodePath(dir))).toBe(sources.image);
    expect(await downloads()).toEqual([]);
  });

  it.each([
    ['is missing', null],
    ['is older', 'echo v24.23.9'],
    ['does not run', 'exit 1'],
  ])("downloads one when the image's %s", async (_case, body) => {
    if (body !== null) await command(sources.image, body);
    expect(await setUp()).toBeNull();
    expect(
      execFileSync(ownNodePath(dir), { encoding: 'utf8', env }).trim(),
    ).toBe(`v${OWN_NODE_VERSION}`);
    expect(await downloads()).toHaveLength(1);
    // Nothing else stays: no archive, lock or failure.
    expect(await readdir(join(dir, '.cache', 'jeeves'))).toEqual([
      `node-v${OWN_NODE_VERSION}`,
    ]);
  });

  it('goes on to the next source when one fails', async () => {
    await rm(join(dir, 'served', 'one.test'));
    expect(await setUp()).toBeNull();
    expect(await readFile(ownNodePath(dir), 'utf8')).toBe(BINARY);
  });

  it('refuses a binary with another checksum', async () => {
    sources = { ...sources, sha256: '0'.repeat(64) };
    const wrong = "the download's checksum is wrong";
    expect(await setUp()).toBe(`one.test: ${wrong}; two.test: ${wrong}`);
    expect(existsSync(ownNodePath(dir))).toBe(false);
  });

  it('refuses a binary that does not run here', async () => {
    const other = '#!/bin/sh\nexit 126\n';
    await writeFile(join(dir, 'pkg', 'bin', 'node'), other);
    await serve();
    const sha256 = createHash('sha256').update(other).digest('hex');
    sources = { ...sources, sha256 };
    expect(await setUp()).toContain("one.test: the download doesn't run on");
    expect(existsSync(ownNodePath(dir))).toBe(false);
  });

  it('takes over from a hook that was stopped, and clears what it left', async () => {
    const cache = join(dir, '.cache', 'jeeves');
    const lock = join(cache, `node-v${OWN_NODE_VERSION}.lock`);
    const others = 'tmp-v99.0.0-x';
    for (const left of [`tmp-v${OWN_NODE_VERSION}-x`, others])
      await mkdir(join(cache, left), { recursive: true });
    await writeFile(lock, 'gone');
    const before = new Date(Date.now() - 11_000);
    await utimes(lock, before, before);
    expect(await setUp()).toBeNull();
    // Another version's download is another lock's.
    expect(await readdir(cache)).toEqual([`node-v${OWN_NODE_VERSION}`, others]);
  });

  it('keeps its lock fresh while it works', async () => {
    const cache = join(dir, '.cache', 'jeeves');
    const lock = join(cache, `node-v${OWN_NODE_VERSION}.lock`);
    await command(sources.image, 'exit 1');
    await command(
      join(dir, 'bin', 'curl'),
      `touch -d '1 minute ago' "${lock}"; sleep 2.5; stat -c %Y "${lock}" >> "${dir}/renewed"; exit 22`,
    );
    const started = Date.now();
    await setUp();
    const [renewed] = (await readFile(join(dir, 'renewed'), 'utf8')).split(
      '\n',
    );
    expect(Number(renewed) * 1000).toBeGreaterThan(started - 2000);
  }, 10_000);

  it('lets one hook do it when several start at once', async () => {
    const all = await Promise.all([setUp(), setUp(), setUp(), setUp()]);
    expect(all).toEqual([null, null, null, null]);
    expect(await downloads()).toHaveLength(1);
  });

  it("gives the first hook's reason to the others, and tries again later", async () => {
    await rm(join(dir, 'served'), { recursive: true });
    const reason = 'one.test: curl: no one.test; two.test: curl: no two.test';
    expect(await Promise.all([setUp(), setUp(), setUp()])).toEqual([
      reason,
      reason,
      reason,
    ]);
    expect(await downloads()).toHaveLength(2);
    const failed = join(
      dir,
      '.cache',
      'jeeves',
      `node-v${OWN_NODE_VERSION}.failed`,
    );
    const before = new Date(Date.now() - FAILURE_STANDS_MS - 1000);
    await utimes(failed, before, before);
    expect(await setUp()).toBe(reason);
    expect(await downloads()).toHaveLength(4);
  });

  it("replaces a link to an image's Node that is gone", async () => {
    const target = ownNodePath(dir);
    await mkdir(dirname(target), { recursive: true });
    await symlink(join(dir, 'gone'), target);
    await command(sources.image, 'echo v24.99.0');
    expect(await setUp()).toBeNull();
    expect(await readlink(target)).toBe(sources.image);
  });

  it("says why when it can't write its folder", async () => {
    await writeFile(join(dir, '.cache'), '');
    expect(await setUp()).toContain('ENOTDIR');
  });
});

describe('OWN_NODE_SOURCES', () => {
  it('names its version in every download', () => {
    for (const { url } of OWN_NODE_SOURCES.downloads)
      expect(url).toContain(OWN_NODE_VERSION);
  });
});
