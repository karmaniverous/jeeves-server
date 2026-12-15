/**
 * `receivedAtFor` (Decisions 66, 182): the first time a record id is seen, the same for a day, kept in memory and in the file beside the queue (a restart reads it back), ids older than a day pruned, an unreadable or malformed file read as empty.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  forgetRecordIds,
  pruneRecordIds,
  receivedAtFor,
  RECORD_ID_TTL_MS,
  recordIdsPathOf,
} from './recordIds.js';

const ANN = 'ann@example.com';
const T0 = Date.parse('2026-12-14T05:30:00.123Z');
const iso = (ms: number) => new Date(ms).toISOString();

let dir: string;
let queue: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'record-ids-'));
  queue = path.join(dir, 'queue.jsonl');
  forgetRecordIds();
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

/** The file's content. */
const saved = (): unknown =>
  JSON.parse(fs.readFileSync(recordIdsPathOf(queue), 'utf8'));

describe('receivedAtFor', () => {
  it('stamps a new id now and saves it beside the queue', () => {
    expect(receivedAtFor(queue, ANN, 'a', T0)).toBe(iso(T0));
    expect(recordIdsPathOf(queue)).toBe(`${queue}.records.json`);
    expect(saved()).toEqual({ [`${ANN} a`]: iso(T0) });
  });

  it('answers the same time for the id until a day has passed', () => {
    receivedAtFor(queue, ANN, 'a', T0);
    const almost = T0 + RECORD_ID_TTL_MS - 1;
    expect(receivedAtFor(queue, ANN, 'a', almost)).toBe(iso(T0));
    expect(receivedAtFor(queue, ANN, 'a', T0 + RECORD_ID_TTL_MS)).toBe(
      iso(T0 + RECORD_ID_TTL_MS),
    );
  });

  it("keeps each insider's ids apart", () => {
    receivedAtFor(queue, ANN, 'a', T0);
    expect(receivedAtFor(queue, 'bob@example.com', 'a', T0 + 1000)).toBe(
      iso(T0 + 1000),
    );
    expect(receivedAtFor(queue, ANN, 'a', T0 + 2000)).toBe(iso(T0));
  });

  it('keeps the ids across a restart, from the file', () => {
    receivedAtFor(queue, ANN, 'a', T0);
    forgetRecordIds();
    expect(receivedAtFor(queue, ANN, 'a', T0 + 1000)).toBe(iso(T0));
  });

  it('prunes ids older than a day with the next new id, also after a restart', () => {
    receivedAtFor(queue, ANN, 'old', T0);
    receivedAtFor(queue, ANN, 'mid', T0 + RECORD_ID_TTL_MS / 2);
    receivedAtFor(queue, ANN, 'new', T0 + RECORD_ID_TTL_MS);
    expect(Object.keys(saved() as object).sort()).toEqual([
      `${ANN} mid`,
      `${ANN} new`,
    ]);
    forgetRecordIds();
    const later = T0 + RECORD_ID_TTL_MS * 1.5;
    receivedAtFor(queue, ANN, 'newest', later);
    expect(Object.keys(saved() as object).sort()).toEqual([
      `${ANN} new`,
      `${ANN} newest`,
    ]);
  });

  it.each([
    ['unreadable JSON', '{'],
    ['the wrong shape', JSON.stringify({ a: 'yesterday' })],
  ])('reads a file of %s as empty', (_case, content) => {
    fs.writeFileSync(recordIdsPathOf(queue), content);
    expect(receivedAtFor(queue, ANN, 'a', T0)).toBe(iso(T0));
    expect(saved()).toEqual({ [`${ANN} a`]: iso(T0) });
  });

  it('throws when a new id cannot be saved, and stamps it again next time', () => {
    const blocked = path.join(dir, 'file');
    fs.writeFileSync(blocked, '');
    const under = path.join(blocked, 'queue.jsonl');
    expect(() => receivedAtFor(under, ANN, 'a', T0)).toThrow();
    fs.rmSync(blocked);
    expect(receivedAtFor(under, ANN, 'a', T0 + 1000)).toBe(iso(T0 + 1000));
  });
});

describe('pruneRecordIds', () => {
  it('drops the ids older than a day and keeps the rest', () => {
    receivedAtFor(queue, ANN, 'old', T0);
    receivedAtFor(queue, ANN, 'new', T0 + RECORD_ID_TTL_MS - 1);
    pruneRecordIds(queue, T0 + RECORD_ID_TTL_MS);
    expect(saved()).toEqual({
      [`${ANN} new`]: iso(T0 + RECORD_ID_TTL_MS - 1),
    });
    // Read back after a restart: the pruned id is gone there too.
    forgetRecordIds();
    expect(receivedAtFor(queue, ANN, 'old', T0 + RECORD_ID_TTL_MS)).toBe(
      iso(T0 + RECORD_ID_TTL_MS),
    );
  });

  it('writes nothing when no id is old', () => {
    pruneRecordIds(queue, T0);
    expect(fs.existsSync(recordIdsPathOf(queue))).toBe(false);
    receivedAtFor(queue, ANN, 'a', T0);
    fs.utimesSync(recordIdsPathOf(queue), 0, 0);
    pruneRecordIds(queue, T0 + 1);
    expect(fs.statSync(recordIdsPathOf(queue)).mtimeMs).toBe(0);
  });
});
