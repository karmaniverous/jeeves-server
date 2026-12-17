/**
 * The bundled Node check (`hooks/node-check.mjs`), run first at `SessionStart` and written to run on any Node, so that an older one is reported rather than failing silently. Reads stdin; writes stdout.
 *
 * @packageDocumentation
 */

import { nodeCheck } from './nodeVersion.js';
import { runStdio } from './stdio.js';

await runStdio(process.stdin, process.stdout, (stdin) =>
  Promise.resolve(nodeCheck(process.version, stdin, process.env)),
);
