/**
 * The bundled hook script (`hooks/jeeves.mjs`): `node jeeves.mjs <event>` runs one hook on Claude Code's hook input, its requests going through the environment's proxy. Reads stdin, the environment and the plugin's files; writes stdout.
 *
 * @packageDocumentation
 */

import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { useEnvProxy } from './proxy.js';
import { runHook } from './run.js';
import { runStdio } from './stdio.js';

const hooksDir = dirname(fileURLToPath(import.meta.url));

useEnvProxy();

await runStdio(process.stdin, process.stdout, (stdin) =>
  runHook(process.argv[2], { stdin, env: process.env, hooksDir }),
);
