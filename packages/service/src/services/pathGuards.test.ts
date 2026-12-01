/**
 * The paths every file and folder operation refuses: a root (as configured or by its real path), a `.git` folder or anything in it, the server's own config file and caches (or, for a tree operation, a folder holding one), a path that resolves outside every root through a link, and a copy or move into its own source.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  type PathGuards,
  refuseIntoItself,
  refusePath,
  underARoot,
} from './pathGuards.js';

let top = '';
let root = '';
let guards: PathGuards;

beforeEach(() => {
  top = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-g-')));
  root = path.join(top, 'root');
  fs.mkdirSync(path.join(root, 'srv', 'cache'), { recursive: true });
  fs.writeFileSync(path.join(root, 'srv', 'config.json'), '{}');
  guards = {
    roots: [{ id: 'j', label: 'j', fsPath: root + path.sep }],
    protectedPaths: [
      { fsPath: path.join(root, 'srv', 'config.json'), folder: false },
      { fsPath: path.join(root, 'srv', 'cache'), folder: true },
    ],
  };
});

afterEach(() => {
  fs.rmSync(top, { recursive: true, force: true });
});

const at = (...parts: string[]) => path.join(root, ...parts);
const code = (fn: () => void): string | null => {
  try {
    fn();
    return null;
  } catch (error) {
    return (error as { code: string }).code;
  }
};

describe('refusePath', () => {
  it('passes an ordinary path, existing or not', () => {
    expect(
      code(() => {
        refusePath(at('docs', 'a.md'), guards, true);
      }),
    ).toBeNull();
    expect(
      code(() => {
        refusePath(at('srv'), guards, false);
      }),
    ).toBeNull();
  });

  it.each([
    ['a root', () => root],
    ['a .git folder', () => at('repo', '.git')],
    ['inside a .git folder', () => at('repo', '.git', 'HEAD')],
    ['the config file', () => at('srv', 'config.json')],
    ['the cache folder', () => at('srv', 'cache')],
    ['inside the cache folder', () => at('srv', 'cache', 'x.svg')],
  ])('refuses %s (403 SERVER_FORBIDDEN)', (_label, p) => {
    expect(
      code(() => {
        refusePath(p(), guards, false);
      }),
    ).toBe('SERVER_FORBIDDEN');
  });

  it('reads .GIT as .git only where names ignore case (Windows)', () => {
    expect(
      code(() => {
        refusePath(at('repo', '.GIT', 'HEAD'), guards, false);
      }),
    ).toBe(process.platform === 'win32' ? 'SERVER_FORBIDDEN' : null);
  });

  it('refuses a folder holding a protected path only for a tree operation', () => {
    expect(
      code(() => {
        refusePath(at('srv'), guards, true);
      }),
    ).toBe('SERVER_FORBIDDEN');
  });

  it('refuses a link that leads outside every root (403 SERVER_OUT_OF_SCOPE)', () => {
    const outside = path.join(top, 'outside');
    fs.mkdirSync(outside);
    fs.symlinkSync(
      outside,
      at('out'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    expect(
      code(() => {
        refusePath(at('out'), guards, true);
      }),
    ).toBe('SERVER_OUT_OF_SCOPE');
    expect(
      code(() => {
        refusePath(at('out', 'new.md'), guards, false);
      }),
    ).toBe('SERVER_OUT_OF_SCOPE');
  });

  it('refuses a tree holding another root, but not a path beside it', () => {
    const nested = {
      ...guards,
      roots: [
        ...guards.roots,
        { id: 'k', label: 'k', fsPath: at('data', 'inner') },
      ],
    };
    expect(
      code(() => {
        refusePath(at('data'), nested, true);
      }),
    ).toBe('SERVER_FORBIDDEN');
    expect(
      code(() => {
        refusePath(at('data'), nested, false);
      }),
    ).toBeNull();
    expect(
      code(() => {
        refusePath(at('data2'), nested, true);
      }),
    ).toBeNull();
  });

  it('refuses a root reached by its real path behind a link', () => {
    const link = path.join(top, 'alias');
    fs.symlinkSync(
      root,
      link,
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    const linked = {
      ...guards,
      roots: [{ id: 'j', label: 'j', fsPath: link }],
    };
    expect(
      code(() => {
        refusePath(root, linked, false);
      }),
    ).toBe('SERVER_FORBIDDEN');
  });
});

describe('underARoot', () => {
  it('holds a path under a root and nothing beside it', () => {
    expect(underARoot(at('a', 'b'), guards.roots)).toBe(true);
    expect(underARoot(root, guards.roots)).toBe(true);
    expect(underARoot(`${root}-sibling`, guards.roots)).toBe(false);
    expect(underARoot(top, guards.roots)).toBe(false);
  });
});

describe('refuseIntoItself', () => {
  it.each([
    [() => at('r'), () => at('r')],
    [() => at('r'), () => at('r', 'sub', 'r')],
  ])('refuses %#', (source, target) => {
    expect(
      code(() => {
        refuseIntoItself(source(), target());
      }),
    ).toBe('SERVER_INVALID_PATH');
  });

  it('passes a sibling whose name starts the same', () => {
    expect(
      code(() => {
        refuseIntoItself(at('r'), at('r2'));
      }),
    ).toBeNull();
  });
});
