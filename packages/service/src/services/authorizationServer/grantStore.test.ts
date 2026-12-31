import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { Grant } from '@karmaniverous/jeeves-server-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { grantFilePath, readGrantFiles } from './grantFiles.js';
import { loadGrantStore } from './grantStore.js';

let dir: string;
let grantDir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grant-store-'));
  grantDir = path.join(dir, 'grants');
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const hash = (c: string) => c.repeat(64);

/** A grant, with an id made of one character. */
const grant = (c: string, change: Partial<Grant> = {}): Grant => ({
  id: c.repeat(22),
  insider: 'ann@example.com',
  clientId: 'https://claude.ai/oauth/claude-client.json',
  clientName: 'Claude',
  resource: 'mcp',
  permission: 'write',
  refresh: { current: hash(c === 'A' ? 'a' : 'b') },
  createdAt: '2026-12-07T11:00:00.000Z',
  lastRefreshedAt: '2026-12-07T11:00:00.000Z',
  ...change,
});

describe('grant files', () => {
  it.skipIf(process.platform === 'win32')(
    // Windows has no such mode bits.
    'creates the grant folder for its owner only',
    {
      meta: {
        harm: 'secrets',
        catches:
          "Other users of the host can read the folder with the connections' token hashes.",
      },
    },
    async () => {
      const store = await loadGrantStore(grantDir);
      await store.create(grant('A'));
      expect(fs.statSync(grantDir).mode & 0o777).toBe(0o700);
    },
  );

  it(
    'skips files that are no grant, reporting each, and ignores other names',
    {
      meta: {
        harm: 'outage',
        catches:
          'One damaged file in the folder stops the server from loading any connection.',
      },
    },
    async () => {
      fs.mkdirSync(grantDir);
      const write = (name: string, text: string) => {
        fs.writeFileSync(path.join(grantDir, name), text);
      };
      write(`${'A'.repeat(22)}.json`, JSON.stringify(grant('A')));
      write(`${'B'.repeat(22)}.json`, JSON.stringify(grant('C')));
      write(`${'D'.repeat(22)}.json`, '{ not json');
      write(`${'E'.repeat(22)}.json`, JSON.stringify({ id: 'E'.repeat(22) }));
      write('notes.txt', 'x');
      write(`.${'F'.repeat(22)}.json.jeeves-tmp-1`, JSON.stringify(grant('F')));
      const onSkip = vi.fn();
      const grants = await readGrantFiles(grantDir, onSkip);
      expect(grants).toEqual([grant('A')]);
      expect(
        onSkip.mock.calls.map(([file, why]) => [
          path.basename(file as string),
          why as unknown,
        ]),
      ).toEqual([
        [`${'B'.repeat(22)}.json`, 'id is not the file name'],
        [`${'D'.repeat(22)}.json`, expect.stringMatching(/^SyntaxError: /)],
        [`${'E'.repeat(22)}.json`, 'not a grant'],
      ]);
    },
  );
});

describe('loadGrantStore', () => {
  it(
    'loads what an earlier store wrote',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'All connected apps have to be connected again after a restart.',
      },
    },
    async () => {
      const first = await loadGrantStore(grantDir);
      await first.create(grant('A'));
      await first.create(
        grant('B', { clientId: 'https://other.example/c.json' }),
      );
      const second = await loadGrantStore(grantDir);
      expect(
        second
          .list()
          .map((g) => g.id)
          .sort(),
      ).toEqual(['A'.repeat(22), 'B'.repeat(22)]);
      expect(second.get('A'.repeat(22))).toEqual(grant('A'));
      expect(second.grantDir).toBe(grantDir);
    },
  );

  it(
    'does not bring back a grant that was removed',
    {
      meta: {
        harm: 'access',
        catches:
          'An app that the person disconnected is connected again after a restart.',
      },
    },
    async () => {
      const store = await loadGrantStore(grantDir);
      await store.create(grant('A'));
      await store.remove('A'.repeat(22));
      expect((await loadGrantStore(grantDir)).list()).toEqual([]);
    },
  );

  it(
    'replaces a grant file through a temporary file and a rename, never in place',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A crash in the middle of a write leaves a damaged connection file.',
      },
    },
    async () => {
      const store = await loadGrantStore(grantDir);
      await store.create(grant('A'));
      const file = grantFilePath(grantDir, 'A'.repeat(22));
      // bigint: a Windows id is past what a number holds exactly, so two
      // files' ids can round to the same one.
      const idOf = () => fs.statSync(file, { bigint: true }).ino;
      const before = idOf();
      await store.transact('A'.repeat(22), (tx) =>
        tx.save(grant('A', { permission: 'read' })),
      );
      expect(idOf()).not.toBe(before);
      expect(fs.readdirSync(grantDir)).toEqual([`${'A'.repeat(22)}.json`]);
    },
  );
});
