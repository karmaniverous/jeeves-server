/**
 * The bundled hook script (`hooks/jeeves.mjs`): `node --use-env-proxy jeeves.mjs <event>` runs one hook on Claude Code's hook input. Reads stdin, the environment and the plugin's files; writes stdout.
 *
 * @packageDocumentation
 */

import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runHook } from './run.js';
import { runStdio } from './stdio.js';

const hooksDir = dirname(fileURLToPath(import.meta.url));

await runStdio(process.stdin, process.stdout, (stdin) =>
  runHook(process.argv[2], { stdin, env: process.env, hooksDir }),
);
