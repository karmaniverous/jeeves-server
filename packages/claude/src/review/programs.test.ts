import { describe, expect, it } from 'vitest';

import { innerCommand, program, programName } from './programs.js';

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
    [['timeout', '60', 'echo', 'x'], 'timeout', ['60', 'echo', 'x']],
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
  ] as const)('reads %s %j', (name, args, powershell, inner) => {
    expect(innerCommand(name, [...args], powershell)).toEqual(inner);
  });
});
