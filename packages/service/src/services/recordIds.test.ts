/**
 * `receivedAtFor` (Decisions 66, 182): the first time a record id is seen, the same for a day, kept in memory and in the file beside the queue (a restart reads it back), ids older than a day pruned, an unreadable or malformed file read as empty.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  forgetRecordIds,
  receivedAtFor,
  RECORD_ID_TTL_MS,
  recordIdsPathOf,
} from './recordIds.js';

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
    expect(receivedAtFor(queue, 'a', T0)).toBe(iso(T0));
    expect(recordIdsPathOf(queue)).toBe(`${queue}.records.json`);
    expect(saved()).toEqual({ a: iso(T0) });
  });

  it('answers the same time for the id until a day has passed', () => {
    receivedAtFor(queue, 'a', T0);
    const almost = T0 + RECORD_ID_TTL_MS - 1;
    expect(receivedAtFor(queue, 'a', almost)).toBe(iso(T0));
    expect(receivedAtFor(queue, 'a', T0 + RECORD_ID_TTL_MS)).toBe(
      iso(T0 + RECORD_ID_TTL_MS),
    );
  });

  it('keeps the ids across a restart, from the file', () => {
    receivedAtFor(queue, 'a', T0);
    forgetRecordIds();
    expect(receivedAtFor(queue, 'a', T0 + 1000)).toBe(iso(T0));
  });

  it('prunes ids older than a day with the next new id, also after a restart', () => {
    receivedAtFor(queue, 'old', T0);
    receivedAtFor(queue, 'mid', T0 + RECORD_ID_TTL_MS / 2);
    receivedAtFor(queue, 'new', T0 + RECORD_ID_TTL_MS);
    expect(Object.keys(saved() as object).sort()).toEqual(['mid', 'new']);
    forgetRecordIds();
    const later = T0 + RECORD_ID_TTL_MS * 1.5;
    receivedAtFor(queue, 'newest', later);
    expect(Object.keys(saved() as object).sort()).toEqual(['new', 'newest']);
  });

  it.each([
    ['unreadable JSON', '{'],
    ['the wrong shape', JSON.stringify({ a: 'yesterday' })],
  ])('reads a file of %s as empty', (_case, content) => {
    fs.writeFileSync(recordIdsPathOf(queue), content);
    expect(receivedAtFor(queue, 'a', T0)).toBe(iso(T0));
    expect(saved()).toEqual({ a: iso(T0) });
  });

  it('throws when a new id cannot be saved, and stamps it again next time', () => {
    const blocked = path.join(dir, 'file');
    fs.writeFileSync(blocked, '');
    const under = path.join(blocked, 'queue.jsonl');
    expect(() => receivedAtFor(under, 'a', T0)).toThrow();
    fs.rmSync(blocked);
    expect(receivedAtFor(under, 'a', T0 + 1000)).toBe(iso(T0 + 1000));
  });
});
