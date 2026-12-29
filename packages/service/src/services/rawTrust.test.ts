import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { linkFolder } from '../testing/folderLink.js';
import type { RootEntry } from '../util/platform.js';
import { rawTarget, type RawTargetOptions } from './rawTrust.js';

let dir: string;
let roots: RootEntry[];

/** A file system path under the temp folder. */
const at = (...rel: string[]) => path.join(dir, ...rel);

beforeAll(() => {
  dir = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-raw-trust-')),
  );
  fs.mkdirSync(at('apps', 'demo'), { recursive: true });
  fs.writeFileSync(at('apps', 'demo', 'index.html'), '');
  fs.writeFileSync(at('apps', 'outside.html'), '');
  fs.mkdirSync(at('apps', 'other'));
  fs.writeFileSync(at('apps', 'other', 'page.html'), '');
  linkFolder(at('apps', 'other'), at('apps', 'demo', 'link'));
  roots = [{ id: 'r', label: 'r', fsPath: dir }];
});

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

/** The lexical file system path of a browse path under root `r`. */
const fsOf = (urlPath: string) =>
  at(...urlPath.replace(/^\/?r\//i, '').split('/'));

/** Whether a request for `urlPath` is trusted. */
const isTrusted = (
  urlPath: string,
  globs: string[],
  options: Partial<RawTargetOptions> = {},
) =>
  rawTarget(urlPath, fsOf(urlPath), {
    trustedPaths: globs,
    rootsOf: () => roots,
    ...options,
  }).trusted;

const trusted = (urlPath: string, globs: string[]) => isTrusted(urlPath, globs);

describe('rawTarget', () => {
  it.each([
    ['/r/apps/outside.html', ['/r/apps/demo/**']],
    ['/r/apps/demo/index.html', ['/r/apps/demo/*.js']],
  ])(
    'does not trust %s under %j',
    {
      meta: {
        harm: 'access',
        catches:
          "Scripts in files beside the trusted folder run with the visitor's rights.",
      },
    },
    (urlPath, globs) => {
      expect(trusted(urlPath, globs)).toBe(false);
    },
  );

  it(
    'does not trust a link out of the trusted folder',
    {
      meta: {
        harm: 'access',
        catches:
          "Scripts in a file that a trusted folder links to run with the visitor's rights.",
      },
    },
    () => {
      expect(trusted('/r/apps/demo/link/page.html', ['/r/apps/demo/**'])).toBe(
        false,
      );
      expect(trusted('/r/apps/demo/link/page.html', ['/r/apps/**'])).toBe(true);
    },
  );
});
