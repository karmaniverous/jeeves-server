/**
 * The bundled Node check (`hooks/node-check.mjs`), run at `SessionStart` without `--use-env-proxy`, which an older Node refuses before any script runs. Reads stdin; writes stdout.
 *
 * @packageDocumentation
 */

import { nodeCheck } from './nodeVersion.js';
import { runStdio } from './stdio.js';

await runStdio(process.stdin, process.stdout, (stdin) =>
  Promise.resolve(nodeCheck(process.version, stdin)),
);
