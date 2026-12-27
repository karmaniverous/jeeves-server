/**
 * The bundled launcher (`hooks/launch.mjs`, the same in every Jeeves plugin): `node launch.mjs <script> [event]` starts one of the hook scripts beside it in a Node that can run it. Written to run on an old Node. Leaves stdin to the script.
 *
 * @packageDocumentation
 */

import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { launch } from './launch.js';

const hooksDir = dirname(fileURLToPath(import.meta.url));
const [, , script = '', event] = process.argv;

const launched = await launch({
  script,
  event,
  hooksDir,
  nodeVersion: process.version,
  env: process.env,
  home: homedir(),
});
if (launched.ran) process.exitCode = launched.code;
else {
  Object.assign(process.env, launched.env);
  const file = join(hooksDir, `${script}.mjs`);
  // As if Node had been started on the script itself.
  process.argv.splice(1, 2, file);
  await import(pathToFileURL(file).href);
}
