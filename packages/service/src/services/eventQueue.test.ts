/**
 * Event queue service tests.
 *
 * Tests the queue writers (`enqueue` under the queue mutex, with append
 * hygiene) and `appendEvent` (operation and incident entries, written to
 * the event log `listEvents` reads, and purged with it) against temp
 * directories with a mocked config singleton. The processor is tested in
 * the queueProcessor tests.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { QueueEntry } from '../config/types.js';

// Mock getConfig to return temp paths
let tmpDir: string;

const mockConfig = () => ({
  eventLogPath: path.join(tmpDir, 'event-log.jsonl'),
  eventLogPurgeMs: 24 * 60 * 60 * 1000,
  eventQueuePath: path.join(tmpDir, 'event-queue.jsonl'),
  eventQueueCursorPath: path.join(tmpDir, 'event-queue.cursor'),
  eventQueueConcurrency: 3,
});

vi.mock('../config/index.js', () => ({
  getConfig: () => mockConfig(),
}));

// Import after mock
const { appendEvent, enqueue, isQueueEntry, withQueueLock } =
  await import('./eventQueue.js');
const { getRecentEvents } = await import('./eventLog.js');

describe('enqueue', () => {
  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eq-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('creates queue file and writes a valid JSONL entry', async () => {
    await enqueue('test-event', 'node handler.js', { key: 'value' }, 30000);

    const queuePath = path.join(tmpDir, 'event-queue.jsonl');
    expect(fs.existsSync(queuePath)).toBe(true);

    const content = fs.readFileSync(queuePath, 'utf-8').trim();
    const entry = JSON.parse(content) as QueueEntry;

    expect(entry.event).toBe('test-event');
    expect(entry.cmd).toBe('node handler.js');
    expect(entry.body).toEqual({ key: 'value' });
    expect(entry.timeoutMs).toBe(30000);
    expect(entry).not.toHaveProperty('insiders');
    expect(entry.ts).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("marks an insider route's entry and names the insider", async () => {
    await enqueue('claude-record', 'file', {}, 1000, {
      insider: 'ann@example.com',
    });
    const entry = JSON.parse(
      fs.readFileSync(path.join(tmpDir, 'event-queue.jsonl'), 'utf-8'),
    ) as QueueEntry;
    expect(entry).toMatchObject({ insiders: true, insider: 'ann@example.com' });
  });

  it('appends multiple entries as separate JSONL lines', async () => {
    await Promise.all([
      enqueue('event-1', 'cmd1', { a: 1 }, 10000),
      enqueue('event-2', 'cmd2', { b: 2 }, 20000),
      enqueue('event-3', 'cmd3', { c: 3 }, 30000),
    ]);

    const content = fs.readFileSync(
      path.join(tmpDir, 'event-queue.jsonl'),
      'utf-8',
    );
    const lines = content.split('\n').filter((l) => l.trim());

    expect(lines).toHaveLength(3);

    const entries = lines.map((l) => JSON.parse(l) as QueueEntry);
    expect(entries[0].event).toBe('event-1');
    expect(entries[1].event).toBe('event-2');
    expect(entries[2].event).toBe('event-3');
  });

  it('preserves complex body structures', async () => {
    const body = {
      string: 'test',
      number: 42,
      boolean: true,
      null: null,
      array: [1, 'two', { three: 3 }],
      nested: { deep: { deeper: { value: 'found' } } },
    };

    await enqueue('complex', 'cmd', body, 5000);

    const content = fs.readFileSync(
      path.join(tmpDir, 'event-queue.jsonl'),
      'utf-8',
    );
    const entry = JSON.parse(content.trim()) as QueueEntry;
    expect(entry.body).toEqual(body);
  });

  it('appends under the queue mutex: an append waits while it is held', async () => {
    const queuePath = path.join(tmpDir, 'event-queue.jsonl');
    let release: () => void = () => undefined;
    const held = withQueueLock(() => new Promise<void>((r) => (release = r)));
    const appended = enqueue('waits', 'cmd', {}, 1000);
    await new Promise((r) => setTimeout(r, 20));
    expect(fs.existsSync(queuePath)).toBe(false);
    release();
    await Promise.all([held, appended]);
    expect(fs.readFileSync(queuePath, 'utf8')).toContain('"waits"');
  });

  it('closes a torn last line before appending (append hygiene)', async () => {
    const queuePath = path.join(tmpDir, 'event-queue.jsonl');
    fs.writeFileSync(queuePath, '{"torn":');
    await enqueue('after', 'cmd', {}, 1000);
    const lines = fs.readFileSync(queuePath, 'utf8').split('\n');
    expect(lines[0]).toBe('{"torn":');
    expect((JSON.parse(lines[1]) as QueueEntry).event).toBe('after');
  });
});

describe('isQueueEntry', () => {
  const entry = { ts: 't', event: 'e', cmd: 'c', body: {}, timeoutMs: 1 };

  it('accepts an entry', () => {
    expect(isQueueEntry(entry)).toBe(true);
  });

  it("accepts an insider route's entry", () => {
    expect(
      isQueueEntry({ ...entry, insiders: true, insider: 'ann@example.com' }),
    ).toBe(true);
  });

  const transcript = { insider: 'ann@example.com', session: 's' };

  it.each([
    ['a session', transcript],
    ['a session of a project', { ...transcript, project: 'p' }],
  ])('accepts the transcript of %s', (_name, value) => {
    expect(isQueueEntry({ ...entry, transcript: value })).toBe(true);
  });

  it.each([
    ['event', { ...entry, event: 1 }],
    ['cmd', { ...entry, cmd: null }],
    ['body', { ...entry, body: null }],
    ['body type', { ...entry, body: 'x' }],
    // POST /event accepts objects only (Decision 14, T5).
    ['body array', { ...entry, body: [{}] }],
    ['timeoutMs', { ...entry, timeoutMs: '1' }],
    ['insiders', { ...entry, insiders: false }],
    ['insider', { ...entry, insiders: true, insider: 1 }],
    ['transcript', { ...entry, transcript: null }],
    ['transcript insider', { ...entry, transcript: { session: 's' } }],
    ['transcript session', { ...entry, transcript: { insider: 'a' } }],
    ['project', { ...entry, transcript: { ...transcript, project: 1 } }],
  ])('rejects a bad %s', (_field, value) => {
    expect(isQueueEntry(value)).toBe(false);
  });
});

describe('appendEvent', () => {
  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eq-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('writes to the event log listEvents reads, stamped ts, and no other file', () => {
    appendEvent({ kind: 'pdf_export_error', error: 'boom' });

    expect(fs.readdirSync(tmpDir)).toEqual(['event-log.jsonl']);
    expect(getRecentEvents(10)).toEqual([
      {
        ts: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) as unknown,
        kind: 'pdf_export_error',
        error: 'boom',
      },
    ]);
  });

  it('purges entries older than eventLogPurgeMs, as for webhook entries', () => {
    const old = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    fs.writeFileSync(
      path.join(tmpDir, 'event-log.jsonl'),
      JSON.stringify({ ts: old, kind: 'insider_key_rotated' }) + '\n',
    );

    appendEvent({ kind: 'path_created' });

    expect(
      getRecentEvents(10).map((e) => ('kind' in e ? e.kind : null)),
    ).toEqual(['path_created']);
  });

  it('appends multiple events as separate lines', () => {
    appendEvent({ kind: 'first' });
    appendEvent({ kind: 'second' });

    const content = fs.readFileSync(
      path.join(tmpDir, 'event-log.jsonl'),
      'utf-8',
    );
    const lines = content.split('\n').filter((l) => l.trim());

    expect(lines).toHaveLength(2);
    expect((JSON.parse(lines[0]) as Record<string, unknown>).kind).toBe(
      'first',
    );
    expect((JSON.parse(lines[1]) as Record<string, unknown>).kind).toBe(
      'second',
    );
  });
});
