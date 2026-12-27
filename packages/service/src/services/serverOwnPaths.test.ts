/**
 * The server's own files: the config file as itself and, as folders, its lock, the lock's takeover guard, both caches, the cache of `jeeves-admin` and, only when configured, the grant folder; each also by its real path when a link leads to it.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { makeRuntimeConfig } from '../testing/authFixture.js';
import { serverOwnPaths } from './serverOwnPaths.js';

let dir = '';

beforeEach(() => {
  dir = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), 'own-paths-')),
  );
  fs.mkdirSync(path.join(dir, 'real'));
  fs.writeFileSync(path.join(dir, 'real', 'config.json'), '{}');
});

afterEach(() => {
  fs.rmSync(path.join(dir, 'link'), { force: true });
  fs.rmSync(dir, { recursive: true, force: true });
});

/** The paths of a config, relative to the test folder, by kind. */
function ownPaths(configFolder: string, grantDir?: string) {
  const paths = serverOwnPaths({
    ...makeRuntimeConfig(),
    configPath: path.join(dir, configFolder, 'config.json'),
    exportCachePath: path.join(dir, 'exports'),
    diagramCachePath: path.join(dir, 'diagrams'),
    eventQueuePath: path.join(dir, 'queue.jsonl'),
    ...(grantDir === undefined
      ? {}
      : { authorizationServer: { enabled: false, grantDir } as never }),
  });
  const named = (folder: boolean) =>
    paths
      .filter((p) => p.folder === folder)
      .map((p) => path.relative(dir, p.fsPath).split(path.sep).join('/'));
  return { files: named(false), folders: named(true) };
}

describe('serverOwnPaths', () => {
  it('names the config, its lock, the sharing file, both caches and the one of jeeves-admin', () => {
    expect(ownPaths('real')).toEqual({
      files: ['real/config.json', 'queue.jsonl.sharing.json'],
      folders: [
        'real/config.json.lock',
        'real/config.json.lock.takeover',
        'exports',
        'diagrams',
        'queue.jsonl.claude-admin',
      ],
    });
  });

  it('adds grantDir when set, the authorization server on or off', () => {
    expect(ownPaths('real', path.join(dir, 'grants')).folders).toContain(
      'grants',
    );
  });

  it('names the real path too when the config is loaded through a link', () => {
    fs.symlinkSync(path.join(dir, 'real'), path.join(dir, 'link'), 'junction');
    const { files, folders } = ownPaths('link');
    expect(files).toEqual([
      'link/config.json',
      'real/config.json',
      'queue.jsonl.sharing.json',
    ]);
    // Not made yet, a lock is still found under the real folder.
    expect(folders).toEqual(
      expect.arrayContaining([
        'link/config.json.lock',
        'real/config.json.lock',
        'link/config.json.lock.takeover',
        'real/config.json.lock.takeover',
      ]),
    );
  });
});
