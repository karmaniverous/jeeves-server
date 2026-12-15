import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { sessionIdOf, stateFolder, statePaths } from './paths.js';

describe('stateFolder', () => {
  it('is under ~/.claude/jeeves/<plugin>/', () => {
    expect(stateFolder({}, 'jeeves-a', '/home/ann')).toBe(
      join('/home/ann', '.claude', 'jeeves', 'jeeves-a'),
    );
  });

  it('is under CLAUDE_CONFIG_DIR when that is set', () => {
    expect(
      stateFolder({ CLAUDE_CONFIG_DIR: '/cfg' }, 'jeeves-a', '/home/ann'),
    ).toBe(join('/cfg', 'jeeves', 'jeeves-a'));
  });

  it('ignores an empty CLAUDE_CONFIG_DIR', () => {
    expect(stateFolder({ CLAUDE_CONFIG_DIR: '' }, 'jeeves-a', '/h')).toBe(
      join('/h', '.claude', 'jeeves', 'jeeves-a'),
    );
  });

  it("defaults to the user's home", () => {
    expect(stateFolder({}, 'jeeves-a')).toMatch(
      /[\\/]\.claude[\\/]jeeves[\\/]jeeves-a$/,
    );
  });
});

describe('statePaths', () => {
  it("names the session's file and lock", () => {
    expect(statePaths('/s', 'abc')).toEqual({
      folder: '/s',
      file: join('/s', 'abc.json'),
      lock: join('/s', 'abc.lock'),
    });
  });
});

describe('sessionIdOf', () => {
  it.each([
    ['0f1e-ab_9.json', '0f1e-ab_9'],
    ['a.json.1.tmp', null],
    ['a.lock', null],
    ['../a.json', null],
    ['.json', null],
  ])('reads %s as %s', (name, id) => {
    expect(sessionIdOf(name)).toBe(id);
  });
});
