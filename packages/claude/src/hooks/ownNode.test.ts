import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { OWN_NODE_VERSION, type OwnNodeSources } from './nodeSource.js';
import { ownNodePath, setUpOwnNode } from './ownNode.js';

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

  it(
    'refuses a binary with another checksum',
    {
      meta: {
        harm: 'access',
        catches:
          "A Node download that was tampered with is run on the person's computer.",
      },
    },
    async () => {
      sources = { ...sources, sha256: '0'.repeat(64) };
      const wrong = "the download's checksum is wrong";
      expect(await setUp()).toBe(`one.test: ${wrong}; two.test: ${wrong}`);
      expect(existsSync(ownNodePath(dir))).toBe(false);
    },
  );
});
