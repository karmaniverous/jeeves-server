/**
 * The bundled `jeeves-admin` hook script (`hooks/admin.mjs`): `node admin.mjs <event>` runs one hook on Claude Code's hook input, its requests going through the environment's proxy (server spec 3.22 Design 10). Reads stdin, the environment, `PATH` and the plugin's files; may run `npm`; writes stdout.
 *
 * @packageDocumentation
 */

import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { useEnvProxy } from '../hooks/proxy.js';
import { runStdio } from '../hooks/stdio.js';
import { runAdminHook } from './run.js';

const hooksDir = dirname(fileURLToPath(import.meta.url));

useEnvProxy();

await runStdio(process.stdin, process.stdout, (stdin) =>
  runAdminHook(process.argv[2], { stdin, env: process.env, hooksDir }),
);
