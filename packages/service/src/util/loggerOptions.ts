/**
 * Fastify's logger options for the `logging` config: stdout, one plain file, or files rotated by pino-roll, as jeeves-watcher's are. I/O: opens the rotated file, and reports on stderr.
 *
 * pino-roll starts each file under a name of its own and never renames an open one, which Windows would refuse.
 *
 * @packageDocumentation
 */

import { once } from 'node:events';
import fs from 'node:fs';

import type { FastifyServerOptions } from 'fastify';
import pinoRoll, { type RollStream } from 'pino-roll';

import type { LoggingConfig } from '../config/types.js';
import { errorText } from './errorText.js';

/** Open the rotated log, ready to write; rejects when it can't be opened. */
async function openRotatedLog(
  file: string,
  { maxSize, maxFiles }: Exclude<LoggingConfig['rotation'], false>,
): Promise<RollStream> {
  const stream = await pinoRoll({
    file,
    size: typeof maxSize === 'number' ? `${String(maxSize)}b` : maxSize,
    frequency: 'daily',
    dateFormat: 'yyyy-MM-dd',
    limit: { count: maxFiles, removeOtherLogFiles: true },
    mkdir: true,
  });
  try {
    if (stream.fd < 0) await once(stream, 'ready');
  } catch (error) {
    // Stops pino-roll's daily timer, which would try this file again.
    stream.emit('close');
    throw error;
  }
  // A full disk must not stop the server.
  stream.on('error', (error: unknown) => {
    console.error(`Log file error: ${errorText(error)}`);
  });
  process.once('exit', () => {
    try {
      stream.flushSync();
    } catch {
      // Closed already: nothing is left to write.
    }
  });
  return stream;
}

/**
 * The rotated log, or `undefined` where there can be none: the log is a
 * device such as `/dev/stdout`, or its folder or name doesn't allow dated
 * files. One plain file worked there before: an upgrade must not stop it.
 */
async function rotatedLog(
  file: string,
  rotation: Exclude<LoggingConfig['rotation'], false>,
): Promise<RollStream | undefined> {
  try {
    const existing = fs.statSync(file, { throwIfNoEntry: false });
    if (existing?.isFile() === false) return;
    return await openRotatedLog(file, rotation);
  } catch (error) {
    console.error(`Log rotation is off: ${errorText(error)}`);
  }
}

/**
 * The logger options for the `logging` config.
 *
 * @param logging - The config's `logging` block, if any.
 * @returns Options for Fastify's `logger`.
 */
export async function loggerOptions(
  logging?: LoggingConfig,
): Promise<NonNullable<FastifyServerOptions['logger']>> {
  const level = logging?.level ?? 'info';
  if (!logging?.file) return { level };
  const { file, rotation } = logging;
  const stream =
    rotation === false ? undefined : await rotatedLog(file, rotation);
  if (stream) return { level, stream };
  return {
    level,
    transport: {
      target: 'pino/file',
      options: { destination: file, mkdir: true },
    },
  };
}
