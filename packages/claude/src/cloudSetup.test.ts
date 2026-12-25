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
import { runInNewContext } from 'node:vm';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MIN_TOOLS_NODE } from './admin/start.js';
import { readSourceFiles } from './files.js';
import { text } from './generate/tree.js';
import { MIN_NODE } from './hooks/nodeVersion.js';

const files = await readSourceFiles();
const read = (path: string): string =>
  text(files[`skills/jeeves-cloud-setup/${path}`]);

const skill = read('SKILL.md');
const setup = read('references/setup.sh');
const admin = read('references/admin.sh');
const signIns = read('references/aws-sign-ins.md');

/** Whether the Node check (`OK='…'`) in a text lets a version through. */
const accepts = (source: string, version: string): boolean => {
  const check = /^ *OK='(.+)'$/m.exec(source)?.[1] ?? '';
  const codes: number[] = [];
  runInNewContext(check, {
    process: {
      versions: { node: version },
      exit: (code: number) => codes.push(code),
    },
  });
  expect(codes).toHaveLength(1);
  return codes[0] === 0;
};

describe("jeeves-cloud-setup's scripts", () => {
  it('fit one setup script, with room for more AWS profiles', () => {
    const lines = `${setup}${admin}`.trimEnd().split('\n');
    expect(lines.length).toBeLessThanOrEqual(80);
    const long = lines.filter((line) => Buffer.byteLength(line) > 200);
    expect(long).toEqual([]);
  });

  it.each([
    ['the hooks', setup, MIN_NODE, '24.13.9'],
    ['jeeves-tools', skill, MIN_TOOLS_NODE, '24.22.1'],
  ])('check for the Node %s need', (_, source, oldest, older) => {
    expect(accepts(source, oldest)).toBe(true);
    expect(accepts(source, '24.99.0')).toBe(true);
    expect(accepts(source, '26.0.0')).toBe(true);
    expect(accepts(source, older)).toBe(false);
    expect(accepts(source, '22.99.9')).toBe(false);
  });
});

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

  it('writes the profiles, and keeps them on a second run', async () => {
    await commands('2.32.0');
    expect(run()).toBe('');
    const config = await readFile(join(dir, '.aws', 'config'), 'utf8');
    expect(config.match(/^\[.*\]$/gm)).toEqual([
      '[sso-session <session>]',
      '[profile <profile>]',
    ]);
    expect(run()).toBe('');
    expect(await readFile(join(dir, '.aws', 'config'), 'utf8')).toBe(config);
    await expect(readFile(join(dir, 'downloads'))).rejects.toThrow('ENOENT');
  });

  it('writes the profile of an IAM account from the line for it', async () => {
    await commands('2.32.0');
    const line = /^ {2}section 'profile .*$/m.exec(signIns)?.[0] ?? '';
    const script = admin.replace(
      / {2}section 'sso-session[^]*?(?=\n {2}rm )/,
      () => line.replace('<profile>', 'side').replace('<region>', 'us-east-1'),
    );
    expect(run(script)).toBe('');
    expect(await readFile(join(dir, '.aws', 'config'), 'utf8')).toBe(
      '\n[profile side]\nregion = us-east-1\n',
    );
  });

  it('replaces an older AWS CLI, and never fails when it cannot', async () => {
    await commands('2.31.39');
    expect(run()).toContain('jeeves-admin: setup incomplete');
    expect(await readFile(join(dir, 'downloads'), 'utf8')).toContain(
      'awscli-exe-linux-x86_64.zip',
    );
    // What needs no download is still done.
    expect(await readFile(join(dir, '.aws', 'config'), 'utf8')).toContain(
      '[profile <profile>]',
    );
  });
});
