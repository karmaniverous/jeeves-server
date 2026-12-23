// @vitest-environment node
/**
 * The grant store and its files (spec 3.19 §6.6; Decisions 131, 136): one file per grant, loaded at startup (files that aren't grants skipped), written before memory changes, replaced when the same insider allows the same client and resource again, and changed under the file's lock.
 */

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

/** The grant ids on disk. */
const onDisk = () =>
  fs.existsSync(grantDir) ? fs.readdirSync(grantDir).sort() : [];

describe('grant files', () => {
  it('reads none from a folder that does not exist yet', async () => {
    expect(await readGrantFiles(grantDir, vi.fn())).toEqual([]);
  });

  it('writes a grant as <id>.json', async () => {
    const store = await loadGrantStore(grantDir);
    await store.create(grant('A'));
    expect(onDisk()).toEqual([`${'A'.repeat(22)}.json`]);
    expect(
      JSON.parse(
        fs.readFileSync(grantFilePath(grantDir, 'A'.repeat(22)), 'utf8'),
      ),
    ).toEqual(grant('A'));
  });

  it.skipIf(process.platform === 'win32')(
    // Windows has no such mode bits.
    'creates the grant folder for its owner only',
    async () => {
      const store = await loadGrantStore(grantDir);
      await store.create(grant('A'));
      expect(fs.statSync(grantDir).mode & 0o777).toBe(0o700);
    },
  );

  it('skips files that are no grant, reporting each, and ignores other names', async () => {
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
  });

  it('fails on a grant folder it cannot read', async () => {
    fs.writeFileSync(grantDir, 'a file, not a folder');
    await expect(readGrantFiles(grantDir, vi.fn())).rejects.toThrow();
  });
});

describe('loadGrantStore', () => {
  it('loads past a file that is no grant without being told of it', async () => {
    fs.mkdirSync(grantDir);
    fs.writeFileSync(path.join(grantDir, `${'A'.repeat(22)}.json`), '{}');
    expect((await loadGrantStore(grantDir)).list()).toEqual([]);
  });

  it('loads what an earlier store wrote', async () => {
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
  });

  it('replaces the grant of the same insider, client and resource (Decision 136)', async () => {
    const store = await loadGrantStore(grantDir);
    expect(await store.create(grant('A'))).toBeUndefined();
    expect(await store.create(grant('B'))).toEqual(grant('A'));
    expect(store.list()).toEqual([grant('B')]);
    expect(onDisk()).toEqual([`${'B'.repeat(22)}.json`]);
  });

  it('keeps one grant per connection when consents race (Decision 136)', async () => {
    const store = await loadGrantStore(grantDir);
    const [first, second] = await Promise.all([
      store.create(grant('A')),
      store.create(grant('B')),
    ]);
    expect(store.list()).toEqual([grant('B')]);
    expect([first, second]).toEqual([undefined, grant('A')]);
    await Promise.all([store.create(grant('C')), store.create(grant('D'))]);
    expect(store.list()).toEqual([grant('D')]);
    expect(onDisk()).toEqual([`${'D'.repeat(22)}.json`]);
  });

  it.each([
    ['another insider', { insider: 'bob@example.com' }],
    ['another client', { clientId: 'https://other.example/c.json' }],
  ])('keeps the grant of %s', async (_name, change) => {
    const store = await loadGrantStore(grantDir);
    await store.create(grant('A'));
    expect(await store.create(grant('B', change))).toBeUndefined();
    expect(store.list()).toHaveLength(2);
  });

  it("lists one insider's grants, any case, oldest first", async () => {
    const store = await loadGrantStore(grantDir);
    await store.create(
      grant('A', {
        clientId: 'https://late.example/c.json',
        createdAt: '2026-12-08T00:00:00.000Z',
      }),
    );
    await store.create(grant('B'));
    await store.create(grant('C', { insider: 'bob@example.com' }));
    expect(store.listFor('ANN@example.com').map((g) => g.id)).toEqual([
      'B'.repeat(22),
      'A'.repeat(22),
    ]);
    expect(store.listFor('nobody@example.com')).toEqual([]);
  });

  it('finds a grant by its current or previous refresh hash', async () => {
    const store = await loadGrantStore(grantDir);
    const rotated = grant('A', {
      refresh: {
        current: hash('c'),
        previous: hash('d'),
        rotatedAt: '2026-12-07T12:00:00.000Z',
      },
    });
    await store.create(rotated);
    expect(store.findByRefreshHash(hash('c'))).toEqual({
      grant: rotated,
      match: 'current',
    });
    expect(store.findByRefreshHash(hash('d'))).toEqual({
      grant: rotated,
      match: 'previous',
    });
    expect(store.findByRefreshHash(hash('e'))).toBeUndefined();
  });

  it('saves and removes a grant in a transaction, on disk first', async () => {
    const store = await loadGrantStore(grantDir);
    await store.create(grant('A'));
    const id = 'A'.repeat(22);
    await store.transact(id, async (tx) => {
      expect(tx.grant).toEqual(grant('A'));
      await tx.save(grant('A', { permission: 'read' }));
      expect(tx.grant?.permission).toBe('read');
    });
    expect((await loadGrantStore(grantDir)).get(id)?.permission).toBe('read');
    expect(await store.remove(id)).toEqual(grant('A', { permission: 'read' }));
    expect(store.get(id)).toBeUndefined();
    expect(onDisk()).toEqual([]);
    expect(await store.remove(id)).toBeUndefined();
    await store.transact(id, async (tx) => {
      expect(tx.grant).toBeUndefined();
      await tx.remove();
    });
  });

  it('replaces a grant file through a temporary file and a rename, never in place', async () => {
    const store = await loadGrantStore(grantDir);
    await store.create(grant('A'));
    const file = grantFilePath(grantDir, 'A'.repeat(22));
    const before = fs.statSync(file).ino;
    await store.transact('A'.repeat(22), (tx) =>
      tx.save(grant('A', { permission: 'read' })),
    );
    expect(fs.statSync(file).ino).not.toBe(before);
    expect(fs.readdirSync(grantDir)).toEqual([`${'A'.repeat(22)}.json`]);
  });

  it('refuses to save a grant under another id', async () => {
    const store = await loadGrantStore(grantDir);
    await store.create(grant('A'));
    await expect(
      store.transact('A'.repeat(22), (tx) => tx.save(grant('B'))),
    ).rejects.toThrow(`Grant ${'A'.repeat(22)} can't become ${'B'.repeat(22)}`);
    expect(store.get('B'.repeat(22))).toBeUndefined();
  });

  it('runs one transaction on a grant at a time', async () => {
    const store = await loadGrantStore(grantDir);
    await store.create(grant('A'));
    const order: string[] = [];
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const first = store.transact('A'.repeat(22), async () => {
      order.push('first in');
      await held;
      order.push('first out');
    });
    const second = store.transact('A'.repeat(22), () => {
      order.push('second');
      return Promise.resolve();
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    release();
    await Promise.all([first, second]);
    expect(order).toEqual(['first in', 'first out', 'second']);
  });

  it('keeps memory as it was when a write fails', async () => {
    const store = await loadGrantStore(grantDir);
    fs.writeFileSync(grantDir, 'a file, not a folder');
    await expect(store.create(grant('A'))).rejects.toThrow();
    expect(store.list()).toEqual([]);
    // A failed create doesn't hold up the next one.
    fs.rmSync(grantDir);
    await store.create(grant('B'));
    expect(store.list()).toEqual([grant('B')]);
  });
});
