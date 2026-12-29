import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { grantConfig } from '../testing/authorizationServerFixture.js';
import { SWEEP_AGE_MS } from '../util/tempSweep.js';
import { sweepAtStartup } from './startupSweep.js';

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'startup-sweep-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

/** The parts of a config the sweep reads. */
const paths = () => ({
  configPath: path.join(dir, 'config.json'),
  eventLogPath: path.join(dir, 'logs', 'event-log.jsonl'),
  eventQueueCursorPath: path.join(dir, 'logs', 'event-queue.cursor'),
  eventQueuePath: path.join(dir, 'logs', 'event-queue.jsonl'),
  diagramCachePath: path.join(dir, 'diagrams'),
});

/** Make a file last modified well over the sweep's age ago. */
function oldFile(...parts: string[]): string {
  const file = path.join(dir, ...parts);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'x');
  const at = (Date.now() - 2 * SWEEP_AGE_MS) / 1000;
  fs.utimesSync(file, at, at);
  return file;
}

describe('the grant folder (spec 3.19 §6.6)', () => {
  const withGrants = () => grantConfig(path.join(dir, 'grants'), paths());

  it(
    "loses a crashed write's temporary file, never a grant",
    {
      meta: {
        harm: 'data-loss',
        catches: 'The clean-up at start deletes the connections of apps.',
      },
    },
    async () => {
      const gone = oldFile(
        'grants',
        `.${'A'.repeat(22)}.json.jeeves-tmp-0123456789ab`,
      );
      const kept = [
        oldFile('grants', `${'A'.repeat(22)}.json`),
        oldFile('grants', `${'B'.repeat(22)}.json.tmp`),
      ];
      expect(await sweepAtStartup(withGrants())).toEqual([gone]);
      for (const file of kept) expect(fs.existsSync(file)).toBe(true);
    },
  );
});
