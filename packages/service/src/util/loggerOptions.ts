/**
 * Fastify's logger options for the `logging` config: stdout, one plain file, or files rotated by pino-roll, as jeeves-watcher's are. I/O: opens the rotated file.
 *
 * pino-roll starts each file under a name of its own and never renames an open one, which Windows would refuse.
 *
 * @packageDocumentation
 */

import { once } from 'node:events';

import type { FastifyServerOptions } from 'fastify';
import pinoRoll, { type RollStream } from 'pino-roll';

import type { LoggingConfig } from '../config/types.js';
import { errorText } from './errorText.js';

/** Open the rotated log, ready to write; rejects when it can't be opened. */
async function openRotatedLog(
  file: string,
  { maxSize, frequency, maxFiles }: Exclude<LoggingConfig['rotation'], false>,
): Promise<RollStream> {
  const stream = await pinoRoll({
    file,
    size: typeof maxSize === 'number' ? `${String(maxSize)}b` : maxSize,
    frequency,
    dateFormat: 'yyyy-MM-dd',
    limit: { count: maxFiles, removeOtherLogFiles: true },
    mkdir: true,
  });
  if (stream.fd < 0) await once(stream, 'ready');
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
  if (logging.rotation === false) {
    return {
      level,
      transport: {
        target: 'pino/file',
        options: { destination: logging.file, mkdir: true },
      },
    };
  }
  return {
    level,
    stream: await openRotatedLog(logging.file, logging.rotation),
  };
}
