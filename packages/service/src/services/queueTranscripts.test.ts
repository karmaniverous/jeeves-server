/**
 * The queue's last look at a transcript's setting (server spec 3.23, Design 5): a chunk whose session was turned off while it waited is never given to the drain, and leaves no log entry; every other one runs. Real commands, queue and sharing file.
 */

import fs from 'node:fs';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { QueueEntry } from '../config/types.js';
import { INSIDER_EMAIL, makeRuntimeConfig } from '../testing/authFixture.js';
import { makeQueueFixture } from '../testing/queueFixture.js';

const fx = makeQueueFixture();
const config = makeRuntimeConfig({ overrides: fx });
vi.mock('../config/index.js', () => ({ getConfig: () => config }));

const { drainOnce } = await import('./queueProcessor.js');
const { askOrSet } = await import('./transcripts/sharing.js');

// A file for each command: they run side by side, and Windows lets only one
// of them write to a file at a time.
const ran = path.join(fx.dir, 'ran');
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(fx.dir, { recursive: true, force: true });
});

it(
  'drops only the transcript of a session that is off by now',
  {
    meta: {
      harm: 'access',
      catches: 'A conversation is saved after the person switched saving off.',
    },
  },
  async () => {
    const waiting = (session: string, name = session): string =>
      `${JSON.stringify({
        ts: '2026-12-27T00:00:00.000Z',
        event: session,
        cmd: `echo ${name} > "${path.join(ran, name)}"`,
        body: {},
        timeoutMs: 10_000,
        insiders: true,
        insider: INSIDER_EMAIL,
        transcript: { insider: INSIDER_EMAIL, session },
      } satisfies QueueEntry)}\n`;
    fs.mkdirSync(ran);
    fs.writeFileSync(
      fx.eventQueuePath,
      waiting('kept', 'first') + waiting('stopped') + waiting('kept', 'second'),
    );
    const set = { level: 'session', sharing: 'off' } as const;
    askOrSet(config, INSIDER_EMAIL, { session: 'stopped', set }, Date.now());

    await drainOnce();
    expect(fs.readdirSync(ran).sort()).toEqual(['first', 'second']);
    expect(fs.readFileSync(fx.eventLogPath, 'utf8')).not.toContain('stopped');
  },
);
