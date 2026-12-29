import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Launch, launch } from './launch.js';
import { OWN_NODE_ENV } from './nodeVersion.js';
import { ownNodePath } from './ownNode.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'jeeves-launch-'));
  // A script that says how it was started, then ends with a code of its own.
  await writeFile(
    join(dir, 'review.mjs'),
    `import { writeFileSync } from 'node:fs';
writeFileSync(${JSON.stringify(join(dir, 'ran'))}, JSON.stringify([process.argv.slice(2), process.env.${OWN_NODE_ENV}]));
process.exitCode = 3;`,
  );
});
afterEach(() => rm(dir, { recursive: true, force: true }));

/**
 * Puts a command that starts this test's Node in the place of the hooks' own.
 * Not a link: npm's settings would be written beside the Node it leads to.
 */
const placeNode = async (): Promise<void> => {
  const node = ownNodePath(dir);
  await mkdir(dirname(node), { recursive: true });
  await writeFile(node, `#!/bin/sh\nexec '${process.execPath}' "$@"\n`, {
    mode: 0o755,
  });
};

/** Launches a script on Node 22 in a cloud session. */
const start = (changes: Partial<Launch> = {}) => {
  const setUp = vi.fn(() => Promise.resolve<string | null>(null));
  const launched = launch({
    script: 'review',
    event: 'pre-tool-use',
    hooksDir: dir,
    nodeVersion: 'v22.24.0',
    env: { ...process.env, CLAUDE_CODE_REMOTE: 'true' },
    home: dir,
    setUp,
    ...changes,
  });
  return { launched, setUp };
};

describe('launch', () => {
  // Windows runners can't start the shell script.
  it.skipIf(process.platform === 'win32')(
    "runs the script in the hooks' own Node",
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'On a machine whose own Node is too old the hooks do not run at all, so nothing is guarded or saved.',
      },
    },
    async () => {
      await placeNode();
      expect(await start().launched).toEqual({ ran: true, code: 3 });
      expect(JSON.parse(await readFile(join(dir, 'ran'), 'utf8'))).toEqual([
        ['pre-tool-use'],
        ownNodePath(dir),
      ]);
    },
  );
});
