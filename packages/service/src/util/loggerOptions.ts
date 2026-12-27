/**
 * Fastify's logger options for the `logging` config: stdout, one plain file, or files rotated by pino-roll, as jeeves-watcher's are. I/O: opens the rotated file, and reports on stderr.
 *
 * pino-roll starts each file under a name of its own and never renames an open one, which Windows would refuse.
 *
 * @packageDocumentation
 */

import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';

import type { FastifyServerOptions } from 'fastify';
import pinoRoll, { type RollStream } from 'pino-roll';

import type { LoggingConfig } from '../config/types.js';
import { errorText } from './errorText.js';

/**
 * Whether the log's folder takes new files. A service may be allowed to write
 * its log but not to add files beside it: an upgrade must not stop it.
 */
function canRotate(file: string): boolean {
  try {
    const folder = path.dirname(file);
    fs.mkdirSync(folder, { recursive: true });
    fs.rmdirSync(fs.mkdtempSync(path.join(folder, '.log-rotation-')));
    return true;
  } catch (error) {
    console.error(
      `Log rotation is off, since the log's folder takes no new files: ${errorText(error)}`,
    );
    return false;
  }
}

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
  if (logging.rotation === false || !canRotate(logging.file)) {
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
