/**
 * Levels in scopes (server spec 3.24, Designs 1 and 2) over the real routes: every catalog entry that changes a file or folder, called with each level by each kind of caller, and what the server says beforehand; calls that need a different level on each side; and the pages with a path of their own.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import {
  computeMcpKey,
  type Permission,
  permissionOf,
  SERVER_CATALOG,
  type ServerEntryName,
} from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import type { ActiveAuthorizationServer } from './services/authorizationServer/runtime.js';
import { WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import { catalogRequests } from './testing/catalogRequests.js';
import { filesIn } from './testing/filesIn.js';
import {
  enableAuthorizationServer,
  grantFor,
  patchConfig,
} from './testing/grantWire.js';
import { bearer } from './testing/mcpClient.js';
import { type McpWire, startMcpWire } from './testing/mcpWire.js';
import { computeInsiderKey } from './util/crypto.js';
import { sha256Of } from './util/fileSha256.js';

/** Changing entries that name no file or folder, and what decides instead. */
const WITHOUT_PATH: Partial<Record<ServerEntryName, string>> = {
  configApply: 'administrators only',
  sendMagicLink: 'open to all',
  rotateKey: "the caller's own key",
  mcpKeyCreate: "the caller's own key",
  mcpKeyRotate: "the caller's own key",
  revokeSessions: "the caller's own sessions",
  grantRevoke: "the caller's own connections",
  transcriptSetting: "the caller's own setting",
  transcriptPass: 'a ticket',
  oauthStart: 'credentials, not files',
  receiveEvent: '/event, below',
  record: '/event, below',
  eventLink: 'administrators only',
  runnerRunJob: '/runner, in runnerAccess.test.ts',
  runnerEnableJob: '/runner, in runnerAccess.test.ts',
  runnerDisableJob: '/runner, in runnerAccess.test.ts',
};

const CHANGING = SERVER_CATALOG.entries.filter(
  (entry) => permissionOf(entry) !== 'read' && !WITHOUT_PATH[entry.name],
);
const READING = SERVER_CATALOG.entries.filter((entry) => entry.kind === 'read');

let mcp: McpWire;
let as: ActiveAuthorizationServer;
/** The connected app that a test acts as. */
let app: Record<string, string>;

/** `/root/public/**`, the folder the requests are about. */
const pattern = () => `${mcp.wire.rootUrl}/public/**`;

/** Scopes on that folder, by name, and the level that they give. */
const SCOPES: Record<string, { held: Permission; scopes: () => object }> = {
  read: {
    held: 'read',
    scopes: () => ({ allow: [{ path: pattern(), level: 'read' }] }),
  },
  // Without an allow everything is allowed, before levels are looked at.
  keep: {
    held: 'read',
    scopes: () => ({ deny: [{ path: pattern(), level: 'write' }] }),
  },
  write: {
    held: 'write',
    scopes: () => ({ allow: [{ path: pattern(), level: 'write' }] }),
  },
  full: {
    held: 'destructive',
    scopes: () => ({ allow: [{ path: pattern(), level: 'destructive' }] }),
  },
};

const LEVELS: readonly Permission[] = ['read', 'write', 'destructive'];
const includes = (held: Permission, needed: Permission) =>
  LEVELS.indexOf(held) >= LEVELS.indexOf(needed);

const email = (name: string) => `${name}@levels.test`;
const sessionOf = (name: string) => ({
  cookie: `jeeves_session=${createSessionCookie(email(name), WIRE_SESSION_SECRET)}`,
});

/** A caller: what it adds to a request, and the level it should have. */
interface Caller {
  label: string;
  held: Permission;
  scheme: 'cookie' | 'query' | 'bearer';
  headers: () => Record<string, string>;
  query?: string;
  /** Of an app: the person who connected it, and the level it was given. */
  grant?: { name: string; permission: Permission };
}

const CALLERS: Caller[] = [
  ...Object.entries(SCOPES).flatMap(([name, { held }]): Caller[] => [
    {
      label: `session, ${name}`,
      held,
      scheme: 'cookie',
      headers: () => sessionOf(name),
    },
    {
      label: `machine key, ${name}`,
      held,
      scheme: 'query',
      headers: () => ({}),
      query: `k=${computeInsiderKey(`machine-${name}`)}`,
    },
    {
      label: `MCP key, ${name}`,
      held,
      scheme: 'bearer',
      headers: () => bearer(computeMcpKey(`mcp-${name}`)),
    },
  ]),
  ...(
    [
      ['read', 'destructive', 'read'],
      ['full', 'read', 'read'],
      ['full', 'write', 'write'],
      ['full', 'destructive', 'destructive'],
    ] as const
  ).map(([name, permission, held]): Caller => ({
    label: `app with ${permission}, ${name}`,
    held,
    scheme: 'bearer',
    headers: () => app,
    grant: { name, permission },
  })),
];

beforeAll(async () => {
  mcp = await startMcpWire();
  const each = (entry: (name: string) => [string, object]) =>
    Object.fromEntries(Object.keys(SCOPES).map(entry));
  patchConfig({
    scopes: each((name) => [name, SCOPES[name].scopes()]),
    insiders: each((name) => [
      email(name),
      { scopes: name, seed: `seed-${name}`, mcpSeed: `mcp-${name}` },
    ]),
    keys: each((name) => [
      name,
      { key: `machine-${name}`, scopes: SCOPES[name].scopes() },
    ]),
  });
  as = await enableAuthorizationServer(mcp);
});

afterAll(async () => {
  await mcp.wire.close();
});

const PUBLIC_FILES = {
  'shared.md': '# Shared\n',
  'deeper/leaf.md': '# Leaf\n',
};

const publicDir = () => path.join(mcp.wire.contentDir, 'public');

/** Put the folder's files back. */
function restore(): void {
  fs.rmSync(publicDir(), { recursive: true, force: true });
  for (const [name, text] of Object.entries(PUBLIC_FILES)) {
    const file = path.join(publicDir(), name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
}

/** Call an entry about the folder's file, as a caller. */
async function call(name: ServerEntryName, caller: Caller) {
  const { url, payload } = catalogRequests({
    folder: `${mcp.wire.rootUrl.slice(1)}/public`,
    file: 'shared.md',
    text: PUBLIC_FILES['shared.md'],
    sha256: sha256Of(Buffer.from(PUBLIC_FILES['shared.md'])),
    fsPath: path.join(publicDir(), 'shared.md'),
  })[name];
  const { method } = SERVER_CATALOG.entries.find((e) => e.name === name) ?? {};
  return send(caller, method ?? 'GET', url, payload);
}

/** Send any request as a caller. */
const send = (caller: Caller, method: string, url: string, payload?: object) =>
  mcp.wire.app.inject({
    method: method as 'GET',
    url: caller.query
      ? `${url}${url.includes('?') ? '&' : '?'}${caller.query}`
      : url,
    headers: {
      ...caller.headers(),
      ...(Buffer.isBuffer(payload)
        ? { 'content-type': 'application/octet-stream' }
        : {}),
    },
    ...(method === 'GET' || method === 'DELETE' ? {} : { payload }),
  });

/** What `authStatus` says about paths. */
const checked = async (caller: Caller, ...paths: string[]) => {
  const query = paths.map((p) => `check=${encodeURIComponent(p)}`).join('&');
  const res = await send(caller, 'GET', `/api/auth/status?${query}`);
  return res
    .json<{ access?: { path: string; level: Permission | null }[] }>()
    .access?.map(({ level }) => level);
};

describe.each(CALLERS)('$label', (caller) => {
  beforeAll(async () => {
    if (!caller.grant) return;
    const { name, permission } = caller.grant;
    const { tokens } = await grantFor(as, permission, email(name));
    app = bearer(tokens.accessToken);
  });

  const takes = (entry: (typeof CHANGING)[number]) =>
    entry.auth !== 'none' &&
    entry.auth.schemes.some((s) => s.in === caller.scheme);

  it(
    'changes exactly what its level allows, as the server says beforehand',
    {
      meta: {
        harm: 'access',
        catches:
          'Someone who may only read a folder changes it by one of the calls, or the server says something else than it does.',
      },
    },
    async () => {
      const file = `${mcp.wire.rootUrl}/public/shared.md`;
      expect(await checked(caller, file, file.slice(1))).toEqual([
        caller.held,
        caller.held,
      ]);
      const outcomes: Record<string, unknown> = {};
      const expected: Record<string, unknown> = {};
      for (const entry of CHANGING.filter(takes)) {
        restore();
        const res = await call(entry.name, caller);
        const allowed = includes(caller.held, permissionOf(entry));
        expected[entry.name] = allowed ? 'done' : 'refused, unchanged';
        const same = isDeepStrictEqual(filesIn(publicDir()), PUBLIC_FILES);
        outcomes[entry.name] =
          res.statusCode < 300
            ? 'done'
            : res.statusCode === 403 && same
              ? 'refused, unchanged'
              : `${String(res.statusCode)} ${res.body}`;
      }
      expect(outcomes).toEqual(expected);
      expect(Object.keys(outcomes).length).toBeGreaterThan(5);
    },
  );
});

describe('reading', () => {
  it(
    'leaves every file as it was, whatever the entry',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A call that is declared as reading changes a file, so someone who may only read can change it.',
      },
    },
    async () => {
      restore();
      const before = filesIn(mcp.wire.contentDir);
      const caller = CALLERS[0];
      for (const { name } of READING) await call(name, caller);
      expect(filesIn(mcp.wire.contentDir)).toEqual(before);
    },
  );
});
