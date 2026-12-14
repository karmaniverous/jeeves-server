/**
 * Finding the host's general skills (Decisions 178, 185): `claude.jeevesDir` alone when set, else beside the service's package scope, else under `npm root -g`, and an error naming every place tried.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { findGeneralSkills, npmRootGlobal } from './generalSkills.js';

let root: string;
/** `<root>/<rel>/@karmaniverous/jeeves`, with skills/general when `skills`. */
const jeevesAt = (rel: string, skills = true): string => {
  const dir = path.join(root, rel, '@karmaniverous', 'jeeves');
  fs.mkdirSync(path.join(dir, skills ? 'skills/general' : ''), {
    recursive: true,
  });
  return dir;
};
const general = (dir: string) => path.join(dir, 'skills', 'general');
const serviceRoot = () =>
  path.join(root, 'lib', '@karmaniverous', 'jeeves-server');

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'general-skills-'));
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const never = () => Promise.reject(new Error('not called'));

describe('findGeneralSkills', () => {
  it('uses claude.jeevesDir alone', async () => {
    jeevesAt('lib');
    const own = path.join(root, 'own');
    fs.mkdirSync(path.join(own, 'skills', 'general'), { recursive: true });
    await expect(
      findGeneralSkills({
        jeevesDir: own,
        serviceRoot: serviceRoot(),
        globalRoot: never,
      }),
    ).resolves.toBe(general(own));
    await expect(
      findGeneralSkills({
        jeevesDir: path.join(root, 'none'),
        serviceRoot: serviceRoot(),
      }),
    ).rejects.toThrow(/claude\.jeevesDir has no/);
  });

  it('finds the sibling of the service package scope first', async () => {
    const beside = jeevesAt('lib');
    await expect(
      findGeneralSkills({ serviceRoot: serviceRoot(), globalRoot: never }),
    ).resolves.toBe(general(beside));
  });

  it('falls back to npm root -g', async () => {
    const global = jeevesAt('global');
    await expect(
      findGeneralSkills({
        serviceRoot: serviceRoot(),
        globalRoot: () => Promise.resolve(path.join(root, 'global')),
      }),
    ).resolves.toBe(general(global));
  });

  it.each([
    [
      'a global root without it',
      () => Promise.resolve(path.join(root, 'empty')),
      /empty/,
    ],
    [
      'npm root -g failing',
      () => Promise.reject(new Error('npm missing')),
      /npm root -g \(npm missing\)/,
    ],
  ])('names every place tried, with %s', async (_name, globalRoot, also) => {
    jeevesAt('lib', false);
    const tried = findGeneralSkills({ serviceRoot: serviceRoot(), globalRoot });
    await expect(tried).rejects.toThrow(/No global @karmaniverous\/jeeves/);
    await expect(tried).rejects.toThrow(also);
    await expect(tried).rejects.toThrow(
      general(path.join(root, 'lib', '@karmaniverous', 'jeeves')),
    );
  });

  it('asks npm for the global root', async () => {
    await expect(npmRootGlobal()).resolves.toMatch(/node_modules$/);
  });
});
