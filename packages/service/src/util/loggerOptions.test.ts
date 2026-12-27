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
  if (typeof logger === 'object' && 'stream' in logger)
    streams.push(logger.stream as unknown as RollStream);
  return Fastify({ logger });
}

const logs = () => fs.readdirSync(path.dirname(file)).sort();
const read = (name: string) =>
  fs.readFileSync(path.join(path.dirname(file), name), 'utf8');
const ROTATED = /^server\.\d{4}-\d{2}-\d{2}\.\d+\.log$/;

describe('loggerOptions', () => {
  it('logs to stdout without a file, at the level set', async () => {
    expect(await loggerOptions()).toEqual({ level: 'info' });
    expect(await loggerOptions(loaded({ level: 'warn' }))).toEqual({
      level: 'warn',
    });
  });

  it('rotates by default, leaving the log of an earlier version alone', async () => {
    fs.mkdirSync(path.dirname(file));
    fs.writeFileSync(file, 'from before\n');
    const app = await start({ file });
    app.log.info('first line');
    await stop();

    const [rotated] = logs();
    expect(rotated).toMatch(ROTATED);
    expect(read(rotated)).toContain('first line');
    expect(logs()).toEqual([rotated, 'server.log']);
    expect(read('server.log')).toBe('from before\n');
  });

  it('keeps maxFiles files besides the current one, over restarts, and no other file is touched', async () => {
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
  });

  it('writes one plain file when rotation is off', async () => {
    const app = await start({ file, rotation: false });
    app.log.info('plain');
    await vi.waitFor(() => {
      expect(read('server.log')).toContain('plain');
    });
    expect(logs()).toEqual(['server.log']);
  });

  it('writes what is buffered when the process exits', async () => {
    const before = process.listeners('exit');
    const app = await start({ file });
    const flush = process.listeners('exit').find((l) => !before.includes(l));
    for (let i = 0; i < 500; i++) app.log.info('x'.repeat(500));
    app.log.info('last line');
    flush?.(1);

    expect(read(logs()[0])).toContain('last line');
  });

  it('reports a failed write, and goes on', async () => {
    const error = vi.spyOn(console, 'error').mockReturnValue();
    await start({ file });
    streams[0].emit('error', new Error('ENOSPC: no space left'));
    expect(error).toHaveBeenCalledWith('Log file error: ENOSPC: no space left');
    error.mockRestore();
  });

  it.each([
    ['folder', () => file],
    // pino-roll refuses it, though Linux doesn't.
    ['name', () => path.join(dir, 'a:b.log')],
  ])(
    'writes one plain file, and says why, where the %s allows no dated files',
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

  it('stops the daily timer of a log that could not be opened', async () => {
    const error = vi.spyOn(console, 'error').mockReturnValue();
    const cleared = vi.spyOn(globalThis, 'clearTimeout');
    fs.writeFileSync(path.dirname(file), 'a file where the folder should be');
    const scheduled = vi.spyOn(globalThis, 'setTimeout');
    await loggerOptions(loaded({ file }));
    const daily = scheduled.mock.results.map(({ value }): unknown => value);
    expect(daily).toHaveLength(1);
    expect(cleared).toHaveBeenCalledWith(daily[0]);
    for (const spy of [error, cleared, scheduled]) spy.mockRestore();
  });

  it('never rotates what is not a file, such as /dev/stdout', async () => {
    fs.mkdirSync(file, { recursive: true });
    expect(await loggerOptions(loaded({ file }))).toEqual(
      await loggerOptions(loaded({ file, rotation: false })),
    );
    expect(logs()).toEqual(['server.log']);
  });
});
