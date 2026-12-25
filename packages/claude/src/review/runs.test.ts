import { describe, expect, it } from 'vitest';

import { commandRuns } from './runs.js';

/** A command inside this many `bash -c` shells. */
const nested = (command: string, shells: number): string => {
  let text = command;
  for (let i = 0; i < shells; i++) text = `bash -c ${JSON.stringify(text)}`;
  return text;
};

describe('commandRuns', () => {
  it('lists each program, those inside shells and substitutions included', () => {
    expect(
      commandRuns('git status && bash -c "gh pr list" ; echo $(date)', false),
    ).toEqual([
      { name: 'git', args: ['status'] },
      { name: 'gh', args: ['pr', 'list'] },
      { name: 'date', args: [] },
      { name: 'echo', args: [''] },
    ]);
  });

  it('gives null for a part nested too deep, and still reads the rest', () => {
    // `eval` nests without quoting, so the text stays short.
    const deep = `${'eval '.repeat(20)}git push`;
    expect(commandRuns(`${deep}; git status`, false)).toEqual([
      null,
      { name: 'git', args: ['status'] },
    ]);
    expect(commandRuns(nested('git push', 3), false)).toEqual([
      { name: 'git', args: ['push'] },
    ]);
  });

  it('gives null for a command whose reading throws', () => {
    expect(commandRuns('$('.repeat(100_000), false)).toEqual([null]);
  });

  it("finds a caller's own program after a wrapper's unknown options", () => {
    const command = 'sudo --unknown value tool run';
    expect(commandRuns(command, false)).toEqual([
      { name: 'value', args: ['tool', 'run'] },
    ]);
    expect(commandRuns(command, false, { reads: new Set(['tool']) })).toEqual([
      { name: 'tool', args: ['run'] },
    ]);
  });

  it('reads a heredoc fed to a shell only when asked', () => {
    const command = 'bash <<A; cat <<B\ngit push\nA\ngit pull\nB';
    const outer = [
      { name: 'bash', args: [] },
      { name: 'cat', args: [] },
    ];
    expect(commandRuns(command, false)).toEqual(outer);
    expect(commandRuns(command, false, { heredocs: true })).toEqual([
      outer[0],
      { name: 'git', args: ['push'] },
      { name: 'a', args: [] },
      outer[1],
    ]);
  });
});
