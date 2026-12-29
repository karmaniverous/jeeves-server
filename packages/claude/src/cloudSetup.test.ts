import { execFileSync } from 'node:child_process';
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { readSourceFiles } from './files.js';
import { text } from './generate/tree.js';

const files = await readSourceFiles();
const read = (path: string): string =>
  text(files[`skills/jeeves-cloud-setup/${path}`]);

const admin = read('references/admin.sh');

// The scripts are for the cloud's Linux containers: Windows has no bash of its
// own to run them with.
describe.skipIf(process.platform === 'win32')('the jeeves-admin block', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'cloud-setup-'));
    await mkdir(join(dir, 'bin'));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  /** Puts a stand-in command first on the script's `PATH`. */
  const command = async (name: string, body: string): Promise<void> => {
    const path = join(dir, 'bin', name);
    await writeFile(path, `#!/bin/sh\n${body}\n`);
    await chmod(path, 0o755);
  };

  /** Stand-ins for all that the block looks for or runs. */
  const commands = async (aws: string): Promise<void> => {
    await command('ssh', '');
    await command('ssh-keygen', '');
    await command('session-manager-plugin', '');
    await command('aws', `echo "aws-cli/${aws} Python/3.14"`);
    await command('curl', `echo "$@" >> "${dir}/downloads"; exit 22`);
  };

  /** Runs the block and returns what it prints; a failure throws. */
  const run = (script = admin): string =>
    execFileSync('bash', ['-c', script.replaceAll('/var/tmp/', `${dir}/`)], {
      encoding: 'utf8',
      env: { HOME: dir, PATH: `${dir}/bin:/usr/bin:/bin` },
    });

  it(
    'replaces an older AWS CLI, and never fails when it cannot',
    {
      meta: {
        harm: 'outage',
        catches:
          'A download that fails ends the setup script, and no cloud session starts any more.',
      },
    },
    async () => {
      await commands('2.31.39');
      expect(run()).toContain('jeeves-admin: setup incomplete');
      expect(await readFile(join(dir, 'downloads'), 'utf8')).toContain(
        'awscli-exe-linux-x86_64.zip',
      );
      // What needs no download is still done.
      expect(await readFile(join(dir, '.aws', 'config'), 'utf8')).toContain(
        '[profile <profile>]',
      );
    },
  );
});
