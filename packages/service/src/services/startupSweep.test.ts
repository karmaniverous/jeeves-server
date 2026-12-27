/**
 * The startup sweep (Decisions 112, 114): it covers the folders of the config file, the event log and the queue cursor, the diagram registry and, when OAuth is configured, the credential folder; and removes an old temporary file left there.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { RuntimeConfig } from '../config/types.js';
import { SWEEP_AGE_MS } from '../util/tempSweep.js';
import { serverFilesOf, sweepAtStartup } from './startupSweep.js';

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'startup-sweep-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

/** The parts of a config the sweep reads. */
const configOf = (oauth: boolean) =>
  ({
    configPath: path.join(dir, 'config.json'),
    eventLogPath: path.join(dir, 'logs', 'event-log.jsonl'),
    eventQueueCursorPath: path.join(dir, 'logs', 'event-queue.cursor'),
    eventQueuePath: path.join(dir, 'logs', 'event-queue.jsonl'),
    diagramCachePath: path.join(dir, 'diagrams'),
    oauth: oauth
      ? { credentialDir: path.join(dir, 'creds'), providers: {} }
      : null,
  }) as unknown as RuntimeConfig;

/** Make a file last modified well over the sweep's age ago. */
function oldFile(...parts: string[]): string {
  const file = path.join(dir, ...parts);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'x');
  const at = (Date.now() - 2 * SWEEP_AGE_MS) / 1000;
  fs.utimesSync(file, at, at);
  return file;
}

describe('serverFilesOf', () => {
  it("names the server's own files and the folders of JSON files it writes", () => {
    expect(serverFilesOf(configOf(true))).toEqual({
      files: [
        path.join(dir, 'config.json'),
        path.join(dir, 'logs', 'event-log.jsonl'),
        path.join(dir, 'logs', 'event-queue.cursor'),
        path.join(dir, 'logs', 'event-queue.jsonl.sharing.json'),
      ],
      folders: [
        {
          folder: path.join(dir, 'creds'),
          oldTemp: expect.any(RegExp) as RegExp,
        },
        {
          folder: path.join(dir, 'diagrams', 'sources'),
          oldTemp: expect.any(RegExp) as RegExp,
        },
      ],
    });
  });

  it('leaves the credential folder out without OAuth', () => {
    expect(serverFilesOf(configOf(false)).folders.map((f) => f.folder)).toEqual(
      [path.join(dir, 'diagrams', 'sources')],
    );
  });
});

describe('sweepAtStartup', () => {
  it('removes old temporary files a crash left, of this version and of 3.17', async () => {
    const gone = [
      oldFile('.config.json.jeeves-tmp-0123456789ab'),
      oldFile('.config.json.0123456789ab.tmp'),
      oldFile('logs', '.event-queue.cursor.0123456789ab.tmp'),
      oldFile('creds', 'github-me-oauth2.json.tmp'),
      oldFile('diagrams', 'sources', 'abc.json.77.tmp'),
    ];
    // Kept: the files themselves, and in the two folders anything that is
    // not exactly an old temporary name (another tool's files).
    const kept = [
      oldFile('config.json'),
      oldFile('logs', 'event-log.jsonl'),
      oldFile('creds', 'github-me-oauth2.json'),
      oldFile('creds', 'export.json.tmp'),
      oldFile('creds', 'notes.tmp'),
      oldFile('diagrams', 'sources', 'abc.json.tmp'),
      oldFile('diagrams', 'sources', 'abc.json'),
    ];
    expect((await sweepAtStartup(configOf(true))).sort()).toEqual(gone.sort());
    for (const file of kept) expect(fs.existsSync(file)).toBe(true);
  });
});

describe('the grant folder (spec 3.19 §6.6)', () => {
  const withGrants = () =>
    ({
      ...configOf(false),
      authorizationServer: { grantDir: path.join(dir, 'grants') },
    }) as unknown as RuntimeConfig;

  it('is swept when configured, with no older temporary name', () => {
    expect(serverFilesOf(withGrants()).folders[0]).toEqual({
      folder: path.join(dir, 'grants'),
    });
  });

  it("loses a crashed write's temporary file, never a grant", async () => {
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
  });
});
