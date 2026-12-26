/**
 * Makes an installed jeeves-tools command run on the hooks' own Node (server Decision 234), where the session's `node` is too old for it: npm's command is a script that starts `node` from `PATH`. Only that script's first line changes, so npm still knows the install as its own. Rewrites a file.
 *
 * @packageDocumentation
 */

import { randomUUID } from 'node:crypto';
import { chmod, readFile, realpath, rename, writeFile } from 'node:fs/promises';

/** A first line that starts Node through `env`: `node`, or the path set before. */
const STARTS_NODE =
  /^#!\/usr\/bin\/env(?: -S)? (?:node|\/\S+\/node)(?= |\r?\n)/;

/**
 * The first line's start, for a Node.
 *
 * @param node - The Node's path.
 * @returns The text that {@link STARTS_NODE} matches.
 */
const startsWith = (node: string): string => `#!/usr/bin/env -S ${node}`;

/**
 * Makes a command run on a Node.
 *
 * @param command - The command found on `PATH`.
 * @param node - The Node's path.
 * @returns `null` when it does, else why not.
 */
export const runOn = async (
  command: string,
  node: string,
): Promise<string | null> => {
  try {
    if (/[\s"'\\$]/.test(node))
      return `The path of the Node to run it on can't go in its first line: ${node}`;
    const file = await realpath(command);
    const script = await readFile(file, 'utf8');
    if (!STARTS_NODE.test(script))
      return `${file} doesn't start node in its first line.`;
    const changed = script.replace(STARTS_NODE, () => startsWith(node));
    if (changed === script) return null;
    const temporary = `${file}.${randomUUID()}.tmp`;
    await writeFile(temporary, changed);
    await chmod(temporary, 0o755);
    await rename(temporary, file);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

/**
 * The shell command that does the same after an install made by hand.
 *
 * @param node - The Node's path.
 * @returns The command.
 */
export const runOnCommand = (node: string): string =>
  `sed -i "1s|env -S node |env -S ${node} |" "$(readlink -f "$(command -v jeeves-tools)")"`;
