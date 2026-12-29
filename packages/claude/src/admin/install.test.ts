import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { delimiter, dirname, join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type TempAdmin, tempAdmin } from '../test/adminPlugin.js';
import { npmInstall } from './install.js';

let temp: TempAdmin;
beforeAll(async () => {
  temp = await tempAdmin();
});
afterAll(() => temp.remove());

/** A folder with an `npm` that runs a shell script. */
const fakeNpm = async (name: string, script: string): Promise<string> => {
  const dir = join(temp.root, name);
  await mkdir(dir);
  await writeFile(join(dir, 'npm'), `#!/bin/sh\n${script}\n`);
  await chmod(join(dir, 'npm'), 0o755);
  return dir;
};

// The hook installs only in cloud sessions, which are Linux; `npm` on Windows
// is a `.cmd`, which can't be started without a shell.
describe.skipIf(process.platform === 'win32')('npmInstall', () => {
  it(
    "runs npm outside the session's folder, whose .npmrc is not ours",
    {
      meta: {
        harm: 'access',
        catches:
          'The install takes npm settings from the repository that is open, which can send it to a foreign registry.',
      },
    },
    async () => {
      const dir = await fakeNpm('where', 'pwd; exit 1');
      const env = { PATH: [dir, process.env.PATH].join(delimiter) };
      expect(await npmInstall(temp.tgz, env)).toBe(dirname(temp.tgz));
    },
  );
});
