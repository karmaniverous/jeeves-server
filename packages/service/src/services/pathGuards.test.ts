import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  type PathGuards,
  refusePath,
  refuseResolvedPath,
} from './pathGuards.js';

let top = '';
let root = '';
let guards: PathGuards;

beforeEach(() => {
  // `.native` expands a Windows short name in the temp path; realpathSync doesn't.
  top = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-g-')),
  );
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
  it.each([
    ['a root', () => root, false],
    ['a .git folder', () => at('repo', '.git'), false],
    ['inside a .git folder', () => at('repo', '.git', 'HEAD'), false],
    ['the config file', () => at('srv', 'config.json'), false],
    ['the cache folder', () => at('srv', 'cache'), false],
    ['inside the cache folder', () => at('srv', 'cache', 'x.svg'), false],
    ['to delete the folder that holds them', () => at('srv'), true],
  ])(
    'refuses %s (403 SERVER_FORBIDDEN)',
    {
      meta: {
        harm: 'data-loss',
        catches:
          "A whole root folder, or the server's own files, can be moved or deleted.",
      },
    },
    (_label, p, tree) => {
      expect(
        code(() => {
          refusePath(p(), guards, tree);
        }),
      ).toBe('SERVER_FORBIDDEN');
    },
  );

  it(
    'refuses a link that leads outside every root (403 SERVER_OUT_OF_SCOPE)',
    {
      meta: {
        harm: 'access',
        catches: 'A link leads out of the folders that the server offers.',
      },
    },
    () => {
      const outside = path.join(top, 'outside');
      fs.mkdirSync(outside);
      fs.symlinkSync(
        outside,
        at('out'),
        process.platform === 'win32' ? 'junction' : 'dir',
      );
      // As spelt it is an ordinary path: the lock's real-path check refuses it.
      expect(
        code(() => {
          refusePath(at('out'), guards, true);
        }),
      ).toBeNull();
      expect(
        code(() => {
          refuseResolvedPath(at('out'), guards, true);
        }),
      ).toBe('SERVER_OUT_OF_SCOPE');
      expect(
        code(() => {
          refuseResolvedPath(at('out', 'new.md'), guards, false);
        }),
      ).toBe('SERVER_OUT_OF_SCOPE');
    },
  );

  it(
    'refuses a tree holding another root, but not a path beside it',
    {
      meta: {
        harm: 'data-loss',
        catches: 'Deleting a folder also deletes another root that lies in it.',
      },
    },
    () => {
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
    },
  );
});
