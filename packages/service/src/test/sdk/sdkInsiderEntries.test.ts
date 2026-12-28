/**
 * The SDK's insider entries against the real app (split from `sdkRoundTrip.test.ts`): share-for, content links, resolve path and key rotation; events, search and OAuth; the runner proxy; session revocation, the MCP key routes, the grant routes and the Claude dashboard, from a browser session only; record and sharing, with an MCP key; and the trade of a ticket. Every entry of `INSIDER_ENTRIES` is called.
 */

import path from 'node:path';

import { recordInput } from '@karmaniverous/jeeves-server-claude/contracts/fixtures';
import {
  type ServerClient,
  type ServerEntryName,
} from '@karmaniverous/jeeves-server-sdk';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { startWireApp, type WireApp } from '../wire/wireApp.js';
import { failure, INSIDER_ENTRIES, SDK_KEYS, sdkClient } from './sdkHarness.js';

let wire: WireApp;
let admin: ServerClient;
let root: string;

/** Entries a test below called, checked against `INSIDER_ENTRIES`. */
const called = new Set<ServerEntryName>();

/** Record entries as called. */
const calls = (...names: ServerEntryName[]) => {
  for (const name of names) called.add(name);
};

beforeAll(async () => {
  wire = await startWireApp();
  admin = sdkClient(wire.app, { key: SDK_KEYS.admin });
  root = wire.rootUrl.slice(1);
});

beforeEach(() => {
  wire.reset();
});

afterAll(async () => {
  await wire.close();
});

describe('SDK round trip: insider entries', () => {
  it('share for, content links, resolve path and rotate key', async () => {
    calls('shareFor', 'contentLink', 'readmeLink', 'resolvePath', 'rotateKey');
    const loginSeed = sdkClient(wire.app, { key: SDK_KEYS.loginSeed });
    await expect(
      loginSeed.shareFor({
        path: `/${root}/doc.md`,
        insiders: ['stranger@wire.test'],
      }),
    ).resolves.toBeDefined();
    await expect(admin.contentLink({ file: 'privacy' })).resolves.toBeDefined();
    await expect(admin.readmeLink()).resolves.toBeDefined();
    await expect(
      admin.resolvePath({ fsPath: path.join(wire.contentDir, 'doc.md') }),
    ).resolves.toMatchObject({ browsePath: `${root}/doc.md` });
    await expect(loginSeed.rotateKey()).resolves.toMatchObject({ ok: true });
    await expect(failure(admin.rotateKey())).resolves.toMatchObject({
      status: 403,
      code: 'SERVER_MACHINE_KEY_NOT_ROTATABLE',
    });
  });

  it('events, search and OAuth', async () => {
    calls(
      'receiveEvent',
      'listEvents',
      'eventLink',
      'systemStatus',
      'search',
      'searchFacets',
    );
    calls('oauthStart', 'oauthStatus', 'oauthToken');
    await expect(admin.receiveEvent({ kind: 'ping' })).resolves.toBeDefined();
    await expect(admin.listEvents({ limit: '5' })).resolves.toBeDefined();
    await expect(admin.eventLink({})).resolves.toMatchObject({ exp: null });
    // Nothing else runs in the test app: the server is up, the rest down.
    await expect(admin.systemStatus()).resolves.toMatchObject({
      components: expect.arrayContaining([
        expect.objectContaining({ name: 'server', state: 'up' }),
        expect.objectContaining({ name: 'watcher', state: 'down' }),
      ]) as unknown,
    });
    for (const call of [
      () => admin.search({ query: 'wire' }),
      () => admin.searchFacets(),
    ])
      await expect(failure(call())).resolves.toMatchObject({
        status: 502,
        code: 'SERVER_WATCHER_UNAVAILABLE',
      });
    await expect(
      admin.oauthStart({
        provider: 'wire',
        account: 'me',
        clientId: 'c',
        clientSecret: 's',
      }),
    ).resolves.toBeDefined();
    const account = { provider: 'wire', account: 'me' };
    await expect(admin.oauthStatus(account)).resolves.toBeDefined();
    await expect(admin.oauthToken(account)).resolves.toMatchObject({
      access_token: 'wire-access-token',
    });
  });

  it('runner proxy, with the runner unreachable', async () => {
    const runnerCalls = {
      runnerListJobs: () => admin.runnerListJobs(),
      runnerGetJob: () => admin.runnerGetJob({ id: 'x' }),
      runnerListRuns: () => admin.runnerListRuns({ id: 'x', limit: '5' }),
      runnerRunJob: () => admin.runnerRunJob({ id: 'x' }),
      runnerEnableJob: () => admin.runnerEnableJob({ id: 'x' }),
      runnerDisableJob: () => admin.runnerDisableJob({ id: 'x' }),
      runnerStatus: () => admin.runnerStatus(),
    };
    calls(...(Object.keys(runnerCalls) as ServerEntryName[]));
    for (const call of Object.values(runnerCalls))
      await expect(failure(call())).resolves.toMatchObject({
        status: 503,
        code: 'SERVER_RUNNER_UNAVAILABLE',
      });
  });

  it('revoke sessions, from a browser session only', async () => {
    calls('revokeSessions');
    const session = sdkClient(wire.app, { session: true });
    await expect(
      session.revokeSessions({ target: 'self' }),
    ).resolves.toMatchObject({ target: 'self' });
    // Session-only: a key client sends no credential at all.
    await expect(
      failure(admin.revokeSessions({ target: 'self' })),
    ).resolves.toMatchObject({ status: 401, code: 'SERVER_UNAUTHORIZED' });
  });

  it('MCP key: read, create and rotate, from a browser session only', async () => {
    calls('mcpKey', 'mcpKeyCreate', 'mcpKeyRotate');
    const session = sdkClient(wire.app, { session: true });
    const created = await session.mcpKeyCreate();
    expect(created.key).toMatch(/^[0-9a-f]{64}$/);
    await expect(session.mcpKey()).resolves.toEqual(created);
    const rotated = await session.mcpKeyRotate();
    expect(rotated.key).not.toBe(created.key);
    // Session-only: a key client sends no credential at all.
    await expect(failure(admin.mcpKey())).resolves.toMatchObject({
      status: 401,
      code: 'SERVER_UNAUTHORIZED',
    });
  });

  it('claudeDashboard: nothing served, from a browser session only', async () => {
    calls('claudeDashboard');
    const session = sdkClient(wire.app, { session: true });
    // The wire app starts no plugin service.
    await expect(session.claudeDashboard()).resolves.toMatchObject({
      served: null,
      error: null,
      transcripts: { lastAt: null, lastFailed: false },
    });
    await expect(failure(admin.claudeDashboard())).resolves.toMatchObject({
      status: 401,
      code: 'SERVER_UNAUTHORIZED',
    });
  });

  it('grants: an empty list and 404 while the authorization server is off, from a browser session only', async () => {
    calls('grants', 'grantRevoke');
    const session = sdkClient(wire.app, { session: true });
    await expect(session.grants()).resolves.toEqual([]);
    await expect(
      failure(session.grantRevoke({ id: 'A'.repeat(22) })),
    ).resolves.toMatchObject({ status: 404, code: 'SERVER_NOT_FOUND' });
    await expect(failure(admin.grants())).resolves.toMatchObject({
      status: 401,
      code: 'SERVER_UNAUTHORIZED',
    });
  });

  it('record: with an MCP key as the bearer, and nothing else', async () => {
    calls('record');
    const session = sdkClient(wire.app, { session: true });
    const { key } = await session.mcpKeyCreate();
    const input = recordInput.valid.minimal;
    // No insider route in the wire config: answered, not filed.
    await expect(
      sdkClient(wire.app, { bearer: key }).record(input),
    ).resolves.toMatchObject({ matched: null, recordId: input.recordId });
    // Bearer-only: a key client sends no credential at all.
    await expect(failure(admin.record(input))).resolves.toMatchObject({
      status: 401,
      code: 'SERVER_UNAUTHORIZED',
    });
  });

  it('sharing and transcriptPass: a ticket for an MCP key, a pass for the ticket', async () => {
    calls('sharing', 'transcriptPass');
    const { key } = await sdkClient(wire.app, { session: true }).mcpKeyCreate();
    // The wire config files no transcripts, so nobody can turn it on.
    await expect(
      sdkClient(wire.app, { bearer: key }).sharing({ session: 's' }),
    ).resolves.toMatchObject({ sharing: 'denied', level: null, tell: true });
    await expect(
      failure(sdkClient(wire.app).transcriptPass({ ticket: 'x.y' })),
    ).resolves.toMatchObject({ status: 401, code: 'SERVER_UNAUTHORIZED' });
  });

  it('transcript: nothing is stored where nobody can turn it on', async () => {
    calls('transcript');
    const { key } = await sdkClient(wire.app, { session: true }).mcpKeyCreate();
    await expect(
      sdkClient(wire.app, { bearer: key }).transcript({
        session: 's',
        messages: [{ text: 'a' }],
      }),
    ).resolves.toMatchObject({ stored: false, sharing: 'denied' });
  });

  it('transcriptSetting: from a browser session only', async () => {
    calls('transcriptSetting');
    const body = { set: { level: 'person', sharing: 'off' } } as const;
    await expect(
      sdkClient(wire.app, { session: true }).transcriptSetting(body),
    ).resolves.toEqual({ sharing: 'denied', projects: [], sessions: [] });
    await expect(failure(admin.transcriptSetting(body))).resolves.toMatchObject(
      { status: 401 },
    );
  });

  it('called every insider entry', () => {
    expect([...called].sort()).toEqual([...INSIDER_ENTRIES].sort());
  });
});
