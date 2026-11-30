/**
 * `listEvents`'s reply: one event log holds webhook entries and, since 3.17,
 * the server's operation and incident entries (`kind`), so the reply takes
 * both shapes, each keeping its own fields.
 */

import { describe, expect, it } from 'vitest';

import { SERVER_CATALOG } from './serverCatalog.js';

const reply = SERVER_CATALOG.byName('listEvents').response;

const webhook = { ts: '2026-11-30T10:00:00Z', event: 'a', matched: true };
const operation = {
  ts: '2026-11-30T10:00:01Z',
  kind: 'path_deleted',
  actor: 'ann@example.com',
  paths: ['/j/a'],
  entries: 2,
  userConfirmed: true,
};

describe('listEvents reply', () => {
  it('takes webhook and operation entries together, fields intact', () => {
    expect(reply.parse([operation, webhook])).toEqual([operation, webhook]);
  });

  it.each([
    ['no ts', { kind: 'path_created' }],
    ['neither event nor kind', { ts: '2026-11-30T10:00:00Z' }],
    ['a kind that is not a string', { ts: '2026-11-30T10:00:00Z', kind: 3 }],
  ])('refuses an entry with %s', (_name, entry) => {
    expect(reply.safeParse([entry]).success).toBe(false);
  });
});
