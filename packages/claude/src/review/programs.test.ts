import { describe, expect, it } from 'vitest';

import { innerCommand, program, programName, runsInput } from './programs.js';

describe('programName', () => {
  it.each([
    ['gh', 'gh'],
    ['/usr/bin/git', 'git'],
    ['C:\\bin\\GH.EXE', 'gh'],
  ])('names %j %j', (word, name) => {
    expect(programName(word)).toBe(name);
  });
});

describe('program', () => {
  it.each([
    [['if', 'A=1', 'gh', 'pr'], 'gh', ['pr']],
    [['function', 'f', '{', 'git', 'push'], 'git', ['push']],
    [['sudo', '-u', 'root', 'git', 'push'], 'git', ['push']],
    [['timeout', '60', 'echo', 'x'], 'echo', ['x']],
    [['timeout', '-s', 'KILL', '--', '5', 'git', 'push'], 'git', ['push']],
    [['sudo', '-u', 'git', 'git', 'push'], 'git', ['push']],
    [['xargs', '-I{}', 'echo', 'hi'], 'echo', ['hi']],
    [['xargs', '-I{}', 'echo', 'git', 'push'], 'git', ['push']],
    [['sudo', '--chdir', '/r', 'git', 'push'], 'git', ['push']],
    [['sudo', '--unknown', 'v', 'git', 'push'], 'git', ['push']],
    [['exec', '-a', 'n', 'git', 'push'], 'git', ['push']],
    [['exec', '-a', 'gh', 'git', 'push'], 'git', ['push']],
    [['sudo', '-u', 'gh', 'echo', 'hi'], 'echo', ['hi']],
    [['timeout', '60', 'git', 'push', 'gh'], 'git', ['push', 'gh']],
    [['sudo', 'nice', '-n', '5', 'git', 'push'], 'git', ['push']],
    [['env', '-S', 'git push'], 'eval', ['git push']],
    [['time', 'nice', 'git', 'push'], 'git', ['push']],
    [['env', 'A=1', 'nohup', 'gh', 'pr'], 'gh', ['pr']],
    [['sudo'], '', []],
    [['sudo', '--', 'git', 'push'], 'git', ['push']],
    [['then'], '', []],
  ])('reads %j', (words, name, args) => {
    expect(program(words)).toEqual({ name, args });
  });
});

describe('innerCommand', () => {
  it.each([
    [
      'bash',
      ['-ec', 'git push'],
      false,
      { command: 'git push', powershell: false },
    ],
    ['bash', ['-c'], false, null],
    ['bash', ['x.sh'], false, null],
    ['eval', ['git', 'push'], true, { command: 'git push', powershell: true }],
    [
      'iex',
      ['-Comm', 'git push'],
      false,
      { command: 'git push', powershell: false },
    ],
    [
      'pwsh',
      ['-NoProfile', '-command', 'git', 'push'],
      false,
      { command: 'git push', powershell: true },
    ],
    [
      'cmd',
      ['/C', 'git push'],
      false,
      { command: 'git push', powershell: true },
    ],
    ['git', ['-c', 'x'], false, null],
    ['eval', [], false, { command: '', powershell: false }],
    [
      'eval',
      ['--', 'git push'],
      false,
      { command: 'git push', powershell: false },
    ],
    [
      'cmd',
      ['//c', 'git push'],
      false,
      { command: 'git push', powershell: true },
    ],
  ] as const)('reads %s %j', (name, args, powershell, inner) => {
    expect(innerCommand(name, [...args], powershell)).toEqual(inner);
  });
});

describe('runsInput', () => {
  it.each([
    ['bash', true],
    ['pwsh', true],
    ['cmd', true],
    ['eval', true],
    ['iex', true],
    ['cat', false],
    ['gh', false],
  ])('reads %j as running its input: %j', (name, runs) => {
    expect(runsInput(name)).toBe(runs);
  });
});
