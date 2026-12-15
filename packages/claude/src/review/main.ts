/**
 * The bundled PR review hook script (`jeeves-skills`' `hooks/review.mjs`): `node review.mjs <event>` runs one hook on Claude Code's hook input (Claude plugin spec Decision 72). Reads stdin and the environment; writes stdout. Makes no network call.
 *
 * @packageDocumentation
 */

import { runStdio } from '../hooks/stdio.js';
import { runReviewHook } from './run.js';

await runStdio(process.stdin, process.stdout, (stdin) =>
  runReviewHook(process.argv[2], { stdin, env: process.env }),
);
