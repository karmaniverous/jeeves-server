/**
 * A hook script's process side: reads stdin whole, runs the hook and writes its JSON output on stdout. Reads stdin, writes stdout.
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
 * Runs a hook between stdin and stdout.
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
  const output = await hook(await readAll(stdin));
  if (output !== null) stdout.write(JSON.stringify(output));
};
