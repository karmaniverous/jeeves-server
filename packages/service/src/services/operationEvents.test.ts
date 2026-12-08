/**
 * The operation and key event kinds (T7; next-api.md, Event log): each kind
 * is written with its fields and the actor; an event that doesn't match its
 * kind is refused and nothing is written.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const appendEvent = vi.hoisted(() => vi.fn());
vi.mock('./eventQueue.js', () => ({ appendEvent }));

const { logOperationEvent } = await import('./operationEvents.js');

type Event = Parameters<typeof logOperationEvent>[0];

beforeEach(() => {
  appendEvent.mockClear();
});

const actor = 'ann@example.com';
const GRANT_ID = 'AAAAAAAAAAAAAAAAAAAAAA';
const CLIENT_ID = 'https://claude.ai/oauth/claude-client.json';

const valid: Event[] = [
  { kind: 'insider_key_rotated', email: actor, at: '2026-11-30T10:00:00Z' },
  { kind: 'mcp_key_created', actor },
  { kind: 'mcp_key_rotated', actor },
  { kind: 'insider_sessions_revoked', actor, target: 'self' },
  { kind: 'insider_sessions_revoked', actor, target: 'all' },
  {
    kind: 'download_link_issued',
    actor,
    path: '/j/a.pdf',
    exp: '1767225600000',
  },
  {
    kind: 'file_written',
    actor,
    path: '/j/a.md',
    size: 0,
    sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  },
  {
    kind: 'file_block_edited',
    actor: 'machine',
    path: '/j/a.md',
    size: 12,
    sha256: 'a'.repeat(64),
  },
  { kind: 'path_created', actor: 'machine', paths: ['/j/new'], entries: 1 },
  { kind: 'path_copied', actor, paths: ['/j/a', '/j/b/a'], entries: 3 },
  {
    kind: 'path_deleted',
    actor,
    paths: ['/j/a'],
    entries: 3,
    userConfirmed: true,
  },
  {
    kind: 'path_moved',
    actor,
    paths: ['/j/a', '/d/a'],
    entries: 1,
    userConfirmed: false,
  },
  {
    kind: 'path_renamed',
    actor,
    paths: ['/j/a', '/j/b'],
    entries: 1,
    userConfirmed: true,
  },
  // 3.19 (spec §6.7).
  {
    kind: 'grant_issued',
    actor,
    grantId: GRANT_ID,
    clientId: CLIENT_ID,
    resource: 'mcp',
    permission: 'write',
  },
  ...(
    [
      'insider',
      'client',
      'sessions',
      'replaced',
      'reused',
      'idle',
      'insiderRemoved',
    ] as const
  ).map((reason): Event => ({
    kind: 'grant_revoked',
    actor,
    grantId: GRANT_ID,
    clientId: CLIENT_ID,
    reason,
  })),
  { kind: 'grant_reused', actor, grantId: GRANT_ID, clientId: CLIENT_ID },
  ...(['notAllowed', 'metadata', 'redirect'] as const).map((reason): Event => ({
    kind: 'grant_refused',
    actor: CLIENT_ID,
    clientId: CLIENT_ID,
    reason,
  })),
];

describe('logOperationEvent', () => {
  it.each(valid)('writes $kind as given', (event) => {
    logOperationEvent(event);
    expect(appendEvent).toHaveBeenCalledExactlyOnceWith(event);
  });

  it('logs every kind of the spec', () => {
    expect(new Set(valid.map((e) => e.kind))).toEqual(
      new Set([
        'insider_key_rotated',
        'mcp_key_created',
        'mcp_key_rotated',
        'insider_sessions_revoked',
        'download_link_issued',
        'file_written',
        'file_block_edited',
        'path_created',
        'path_deleted',
        'path_copied',
        'path_moved',
        'path_renamed',
        'grant_issued',
        'grant_revoked',
        'grant_reused',
        'grant_refused',
      ]),
    );
  });

  it.each([
    ['an unknown kind', { kind: 'path_exploded', actor }],
    ['no actor', { kind: 'mcp_key_created', actor: '' }],
    [
      'a destructive event without userConfirmed',
      { kind: 'path_deleted', actor, paths: ['/j/a'], entries: 1 },
    ],
    [
      'a path event without paths',
      { kind: 'path_created', actor, paths: [], entries: 1 },
    ],
    [
      'a revoke for someone else',
      { kind: 'insider_sessions_revoked', actor, target: 'bob' },
    ],
    ['an extra field', { kind: 'mcp_key_rotated', actor, seed: 'secret' }],
    [
      'a grant event with a token in it',
      {
        kind: 'grant_reused',
        actor,
        grantId: GRANT_ID,
        clientId: CLIENT_ID,
        refreshToken: 'secret',
      },
    ],
    [
      'a grant id that is no grant id',
      { kind: 'grant_reused', actor, grantId: '../x', clientId: CLIENT_ID },
    ],
    [
      'an unknown revocation reason',
      {
        kind: 'grant_revoked',
        actor,
        grantId: GRANT_ID,
        clientId: CLIENT_ID,
        reason: 'bored',
      },
    ],
    [
      'an unknown refusal reason',
      { kind: 'grant_refused', actor, clientId: CLIENT_ID, reason: 'bored' },
    ],
    [
      'an unknown permission',
      {
        kind: 'grant_issued',
        actor,
        grantId: GRANT_ID,
        clientId: CLIENT_ID,
        resource: 'mcp',
        permission: 'admin',
      },
    ],
    [
      'a negative count',
      { kind: 'path_copied', actor, paths: ['/a', '/b'], entries: -1 },
    ],
  ])('refuses %s and writes nothing', (_name, event) => {
    expect(() => {
      logOperationEvent(event as Event);
    }).toThrow();
    expect(appendEvent).not.toHaveBeenCalled();
  });
});
