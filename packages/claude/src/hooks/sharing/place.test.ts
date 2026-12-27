import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { HookEnv } from '../settings.js';
import {
  attended,
  inClaudeProject,
  projectName,
  repositoryName,
} from './place.js';

describe('repositoryName', () => {
  it.each([
    'https://github.com/acme/app.git',
    'https://github.com/acme/app/',
    'https://ann:secret@GitHub.com/acme/app',
    'ssh://git@github.com:22/acme/app.git',
    'git@github.com:acme/app.git',
    'github.com:/acme/app',
  ])('is the same for every clone: %s', (address) => {
    expect(repositoryName(address)).toBe('github.com/acme/app');
  });

  it('leaves a password out also of an address that is not valid', () => {
    const address = 'https://ann:p#s@s@github.com/acme/app.git';
    expect(repositoryName(address)).toBe('github.com/acme/app');
  });

  it('keeps an @ in the path of a file', () => {
    expect(repositoryName('file:///srv/a@x/app.git')).toBe('/srv/a@x/app');
  });

  it.each(['/srv/git/app', 'C:/git/app'])('keeps a folder: %s', (address) => {
    expect(repositoryName(`${address}.git`)).toBe(address);
  });
});

describe('projectName', () => {
  let folder: string;
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'jeeves-place-'));
  });
  afterEach(() => rm(folder, { recursive: true, force: true }));

  it.each([true, false])(
    "is the repository's address, remote: %s",
    async (remote) => {
      const git = (...args: string[]) =>
        execFileSync('git', ['-C', folder, ...args]);
      git('init', '--quiet');
      git('remote', 'add', 'origin', 'git@github.com:acme/app.git');
      expect(await projectName(folder, remote)).toBe('github.com/acme/app');
    },
  );

  it('is the folder without a repository, but none in a cloud session', async () => {
    expect(await projectName(folder, false)).toBe(folder);
    expect(await projectName(folder, true)).toBeNull();
  });
});

describe('the environment', () => {
  it.each<[HookEnv, boolean]>([
    [{ CLAUDE_CODE_PROJECTS_SESSION: '1' }, true],
    [{ CLAUDE_CODE_ENTRYPOINT: 'remote_projects' }, true],
    [{ CLAUDE_CODE_ENTRYPOINT: 'remote' }, false],
  ])('tells a claude.ai project: %o', (env, expected) => {
    expect(inClaudeProject(env)).toBe(expected);
  });

  it.each<[HookEnv, string]>([
    [{ CLAUDE_CODE_SESSION_ATTENDED: '1' }, 'yes'],
    [{ CLAUDE_CODE_SESSION_ATTENDED: '0' }, 'no'],
    [{}, 'unknown'],
  ])('tells whether somebody is there: %o', (env, expected) => {
    expect(attended(env)).toBe(expected);
  });
});
