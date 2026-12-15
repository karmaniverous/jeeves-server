/**
 * A hook script's process side: reads stdin whole, runs the hook and writes its JSON output on stdout, never failing the process. Reads stdin, writes stdout.
 *
 * @packageDocumentation
 */

import type { Readable, Writable } from 'node:stream';

import type { HookOutput } from './output.js';

/**
 * Reads a stream whole as UTF-8.
 *
 * @param stream - The stream (stdin).
 * @returns Its text.
 */
export const readAll = async (stream: Readable): Promise<string> => {
  const chunks: Buffer[] = [];
  for await (const chunk of stream)
    chunks.push(
      typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer),
    );
  return Buffer.concat(chunks).toString('utf8');
};

/**
 * Runs a hook between stdin and stdout, failing open at the process level
 * too: a stdin that can't be read, a hook that throws, or a stdout that
 * fails (`EPIPE`) ends the run quietly, so the script exits 0.
 *
 * @param stdin - The input stream.
 * @param stdout - The output stream.
 * @param hook - The hook, given stdin's text.
 */
export const runStdio = async (
  stdin: Readable,
  stdout: Writable,
  hook: (input: string) => Promise<HookOutput | null>,
): Promise<void> => {
  stdout.on('error', () => undefined);
  try {
    const output = await hook(await readAll(stdin));
    if (output !== null) stdout.write(JSON.stringify(output));
  } catch {
    // Failing open: the hook does nothing.
  }
};
