import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Fastify, { type FastifyInstance } from 'fastify';
import type { RollStream } from 'pino-roll';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { jeevesConfigSchema } from '../config/schema.js';
import { loggerOptions } from './loggerOptions.js';

let dir: string;
let file: string;
const streams: RollStream[] = [];

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-log-'));
  file = path.join(dir, 'logs', 'server.log');
});

/** Close every log, as a stop of the server does. */
async function stop(): Promise<void> {
  for (const stream of streams.splice(0)) {
    const closed = once(stream, 'close');
    stream.end();
    await closed;
  }
}

afterEach(async () => {
  await stop();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10 });
});

/** The `logging` block as the server loads it. */
const loaded = (logging: object) =>
  jeevesConfigSchema.parse({
    chromePath: '/chrome',
    auth: { modes: ['keys'] },
    keys: { primary: 'a'.repeat(64) },
    logging,
  }).logging;

/** Start an app that logs as configured. */
async function start(logging: object): Promise<FastifyInstance> {
  const logger = await loggerOptions(loaded(logging));
  if (typeof logger === 'object' && 'stream' in logger) {
    const { stream }: { stream?: unknown } = logger;
    streams.push(stream as RollStream);
  }
  return Fastify({ logger });
}

const logs = () => fs.readdirSync(path.dirname(file)).sort();
const read = (name: string) =>
  fs.readFileSync(path.join(path.dirname(file), name), 'utf8');
const ROTATED = /^server\.\d{4}-\d{2}-\d{2}\.\d+\.log$/;

describe('loggerOptions', () => {
  it(
    'keeps maxFiles files besides the current one, over restarts, and no other file is touched',
    {
      meta: {
        harm: 'data-loss',
        catches:
          "The clean-up of old logs deletes files that are not the server's logs.",
      },
    },
    async () => {
      fs.mkdirSync(path.dirname(file));
      const others = ['server.dev.log', 'server.log', 'other.log'];
      for (const name of others)
        fs.writeFileSync(path.join(path.dirname(file), name), 'keep');
      const rotation = { maxSize: 1000, maxFiles: 2 };

      for (let run = 0; run < 3; run++) {
        const app = await start({ file, rotation });
        for (let i = 0; i < 4; i++) {
          const cleaned = once(streams[0], 'cleanup-complete');
          app.log.info(
            `run ${String(run)} line ${String(i)} ${'x'.repeat(1000)}`,
          );
          await cleaned;
        }
        app.log.info(`end of run ${String(run)}`);
        await stop();
      }

      const rotated = logs().filter((name) => ROTATED.test(name));
      // pino-roll may list the files before the new one is there, or after.
      expect([2, 3]).toContain(rotated.length);
      const text = rotated.map(read).join('');
      expect(text).toContain('end of run 2');
      expect(text).toContain('run 2 line 3');
      expect(text).not.toContain('run 0');
      expect(logs()).toHaveLength(rotated.length + others.length);
      for (const name of others) expect(read(name)).toBe('keep');
    },
  );

  it(
    'reports a failed write, and goes on',
    {
      meta: {
        harm: 'outage',
        catches:
          "A full disk stops the server, because the log's error is not handled.",
      },
    },
    async () => {
      const error = vi.spyOn(console, 'error').mockReturnValue();
      await start({ file });
      streams[0].emit('error', new Error('ENOSPC: no space left'));
      expect(error).toHaveBeenCalledWith(
        'Log file error: ENOSPC: no space left',
      );
      error.mockRestore();
    },
  );

  it.each([
    ['folder', () => file],
    // pino-roll refuses it, though Linux doesn't.
    ['name', () => path.join(dir, 'a:b.log')],
  ])(
    'writes one plain file, and says why, where the %s allows no dated files',
    {
      meta: {
        harm: 'broken-upgrade',
        catches:
          'After an update the server does not start where its log is a device or its folder takes no dated files.',
      },
    },
    async (_, logFile) => {
      const error = vi.spyOn(console, 'error').mockReturnValue();
      fs.writeFileSync(path.dirname(file), 'a file where the folder should be');
      expect(await loggerOptions(loaded({ file: logFile() }))).toEqual(
        await loggerOptions(loaded({ file: logFile(), rotation: false })),
      );
      expect(error).toHaveBeenCalledExactlyOnceWith(
        expect.stringMatching(/^Log rotation is off: ./),
      );
      error.mockRestore();
    },
  );
});
