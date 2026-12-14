/**
 * Finds the host's `@karmaniverous/jeeves` `skills/general/` for generation (spec 3.20 Design 5, Decisions 178, 185): under `claude.jeevesDir` when set, else beside the folder holding the service's own package scope (the global root of a global install), else under `npm root -g`. Reads the file system and may run `npm root -g`.
 *
 * @packageDocumentation
 */

import { exec } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

import { errorText } from '../../util/errorText.js';

/** The package holding the general skills. */
const JEEVES_PACKAGE = path.join('@karmaniverous', 'jeeves');

/** The skills folder inside it. */
const GENERAL = path.join('skills', 'general');

/** Runs `npm root -g` (tests replace it). */
export type GlobalRoot = () => Promise<string>;

/**
 * `npm root -g`, trimmed.
 *
 * @returns The global `node_modules` folder.
 */
export const npmRootGlobal: GlobalRoot = async () =>
  (await promisify(exec)('npm root -g')).stdout.trim();

/**
 * Where the general skills are.
 *
 * @param options - `jeevesDir` (`claude.jeevesDir`), the service's package
 *   root, and `globalRoot` for tests.
 * @returns The folder.
 * @throws Error naming the places looked in, when none holds it.
 */
export async function findGeneralSkills(options: {
  jeevesDir?: string;
  serviceRoot: string;
  globalRoot?: GlobalRoot;
}): Promise<string> {
  if (options.jeevesDir) {
    const dir = path.join(options.jeevesDir, GENERAL);
    if (fs.existsSync(dir)) return dir;
    throw new Error(
      `claude.jeevesDir has no ${GENERAL}: ${dir} does not exist.`,
    );
  }
  // <root>/@karmaniverous/jeeves-server: the scope's parent is <root>.
  const beside = path.join(
    path.dirname(path.dirname(options.serviceRoot)),
    JEEVES_PACKAGE,
    GENERAL,
  );
  if (fs.existsSync(beside)) return beside;
  const tried = [beside];
  try {
    const global = path.join(
      await (options.globalRoot ?? npmRootGlobal)(),
      JEEVES_PACKAGE,
      GENERAL,
    );
    if (fs.existsSync(global)) return global;
    tried.push(global);
  } catch (error) {
    tried.push(`npm root -g (${errorText(error)})`);
  }
  throw new Error(
    `No global @karmaniverous/jeeves with ${GENERAL}: looked in ${tried.join(' and ')}. Install it globally (npm install -g @karmaniverous/jeeves), or set claude.jeevesDir, and restart the service.`,
  );
}
