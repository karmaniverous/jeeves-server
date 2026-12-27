import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Launch, launch } from './launch.js';
import { OWN_NODE_ENV, OWN_NODE_FAILURE_ENV } from './nodeVersion.js';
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
  it.each([
    ['on a new enough Node', { nodeVersion: 'v24.14.0' }],
    ["on a person's computer", { env: {} }],
  ])('leaves the script to this Node %s', async (_case, changes) => {
    const { launched, setUp } = start({ ...changes, event: 'session-start' });
    expect(await launched).toEqual({ ran: false, env: {} });
    expect(setUp).not.toHaveBeenCalled();
    expect(existsSync(join(dir, 'ran'))).toBe(false);
  });

  it.each([
    [undefined, true],
    ['session-start', true],
    ['session-catch-up', true],
    ['pre-tool-use', false],
    ['stop', false],
  ])('sets a Node up for the event %s: %s', async (event, sets) => {
    const { launched, setUp } = start({ event });
    await launched;
    expect(setUp).toHaveBeenCalledTimes(sets ? 1 : 0);
  });

  it("holds jeeves-admin's hooks to the Node jeeves-tools needs", async () => {
    const on = async (nodeVersion: string): Promise<number> => {
      const event = 'session-start';
      const { launched, setUp } = start({
        script: 'admin',
        event,
        nodeVersion,
      });
      await launched;
      return setUp.mock.calls.length;
    };
    expect(await on('v24.22.1')).toBe(1);
    expect(await on('v24.22.2')).toBe(0);
  });

  it('leaves the script to this Node, with the reason, when there is no other', async () => {
    const { launched } = start({
      event: 'session-start',
      setUp: () => Promise.resolve('no network'),
    });
    expect(await launched).toEqual({
      ran: false,
      env: { [OWN_NODE_FAILURE_ENV]: 'no network' },
    });
    expect(await start().launched).toEqual({ ran: false, env: {} });
  });

  // Windows runners can't start the shell script.
  it.skipIf(process.platform === 'win32')(
    "runs the script in the hooks' own Node",
    async () => {
      await placeNode();
      expect(await start().launched).toEqual({ ran: true, code: 3 });
      expect(JSON.parse(await readFile(join(dir, 'ran'), 'utf8'))).toEqual([
        ['pre-tool-use'],
        ownNodePath(dir),
      ]);
    },
  );

  it.skipIf(process.platform === 'win32').each([
    ['session-start', true],
    ['pre-tool-use', false],
  ])(
    "makes the hooks' own Node the session's for the event %s: %s",
    async (event, makes) => {
      await placeNode();
      const file = join(dir, 'env.sh');
      const env = {
        ...process.env,
        CLAUDE_CODE_REMOTE: 'true',
        CLAUDE_ENV_FILE: file,
      };
      await start({ event, env }).launched;
      expect(existsSync(file)).toBe(makes);
      if (!makes) return;
      // npm keeps the global folder of the Node that ran the launch.
      const folder = dirname(dirname(ownNodePath(dir)));
      expect(await readFile(join(folder, 'etc', 'npmrc'), 'utf8')).toMatch(
        `prefix=${dirname(dirname(process.execPath))}\n`,
      );
    },
  );

  it.skipIf(process.platform === 'win32').each([
    ['node-check', 'v24.14.0'],
    ['admin', 'v24.22.2'],
  ] as const)(
    'gives the session a Node new enough for %s: %s',
    async (script, min) => {
      await placeNode();
      await writeFile(join(dir, `${script}.mjs`), '');
      const file = join(dir, 'env.sh');
      await start({
        script,
        event: 'session-start',
        env: {
          ...process.env,
          CLAUDE_CODE_REMOTE: 'true',
          CLAUDE_ENV_FILE: file,
        },
      }).launched;
      expect(await readFile(file, 'utf8')).toContain(` ${min} `);
    },
  );

  it.skipIf(process.platform === 'win32')(
    "leaves the session's Node when the hooks' own couldn't be set up",
    async () => {
      await placeNode();
      const file = join(dir, 'env.sh');
      await start({
        event: 'session-start',
        env: { CLAUDE_CODE_REMOTE: 'true', CLAUDE_ENV_FILE: file },
        setUp: () => Promise.resolve('no network'),
      }).launched;
      expect(existsSync(file)).toBe(false);
    },
  );

  it.skipIf(process.platform === 'win32')(
    "leaves the script to this Node when the hooks' own can't start",
    async () => {
      const node = ownNodePath(dir);
      // A folder passes for a file that may be run, and can't start.
      await mkdir(node, { recursive: true });
      const launched = await start().launched;
      expect(launched.ran).toBe(false);
      expect(JSON.stringify(launched)).toContain('could not be started');
    },
  );

  it.skipIf(process.platform === 'win32')(
    'passes the end of its time on to the script',
    async () => {
      await placeNode();
      const started = join(dir, 'started');
      await writeFile(
        join(dir, 'review.mjs'),
        `import { writeFileSync } from 'node:fs';
process.once('SIGTERM', () => process.exit(4));
setTimeout(() => {}, 20_000);
writeFileSync(${JSON.stringify(started)}, '');`,
      );
      const { launched } = start();
      await vi.waitFor(
        () => {
          expect(existsSync(started)).toBe(true);
        },
        { timeout: 5000 },
      );
      process.emit('SIGTERM');
      expect(await launched).toEqual({ ran: true, code: 4 });
    },
  );
});
