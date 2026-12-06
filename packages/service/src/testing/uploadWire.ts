/**
 * The fixture of the upload replace and upload link tests: the MCP wire app, reset for each test, with `up/old.bin` in the content root; helpers that upload, issue an upload link, PUT to a link's URL with no other credential, read the event log by kind and patch the loaded config. Test support.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, beforeEach } from 'vitest';

import { getConfig, initConfig } from '../config/index.js';
import { sha256Of } from '../util/fileSha256.js';
import { type McpWire, startMcpWire } from './mcpWire.js';
import {
  adminSession,
  call,
  type CallHeaders,
  type CallReply,
} from './wireCalls.js';

/** What `up/old.bin` holds before each test. */
export const OLD = Buffer.from([0, 1, 2, 255]);

/** Its hash. */
export const OLD_SHA = sha256Of(OLD);

/** The running fixture: set by {@link useUploadFixture}'s hooks. */
export const up = { mcp: undefined as unknown as McpWire, dir: '' };

/** Register the hooks that start the app once and remake `up/` per test. */
export function useUploadFixture(): void {
  beforeAll(async () => {
    up.mcp = await startMcpWire();
  });
  afterAll(async () => {
    await up.mcp.wire.close();
  });
  beforeEach(() => {
    up.mcp.wire.reset();
    up.mcp.apply();
    up.dir = path.join(up.mcp.wire.contentDir, 'up');
    fs.mkdirSync(up.dir, { recursive: true });
    fs.writeFileSync(path.join(up.dir, 'old.bin'), OLD);
  });
}

/** The browse path (no leading `/`) of a file under `up/`. */
export const at = (rel: string): string =>
  `${up.mcp.wire.rootUrl.slice(1)}/up/${rel}`;

/** The bytes of a file under `up/`. */
export const onDisk = (rel: string): Buffer =>
  fs.readFileSync(path.join(up.dir, rel));

/**
 * PUT bytes to the upload route.
 *
 * @param rel - The file under `up/`, with any query.
 * @param bytes - The body.
 * @param headers - The caller and any `if-match` (default: the admin session).
 * @returns The reply.
 */
export const upload = (
  rel: string,
  bytes: Buffer,
  headers: CallHeaders = adminSession(),
): Promise<CallReply> =>
  call(up.mcp.wire.app, 'PUT', `/api/upload/${at(rel)}`, headers, bytes);

/**
 * Ask for an upload link.
 *
 * @param rel - The file under `up/`.
 * @param body - The body (`mode`, `expectedSha256`).
 * @param headers - The issuer (default: the admin session).
 * @returns The reply.
 */
export const issue = (
  rel: string,
  body: object,
  headers: CallHeaders = adminSession(),
): Promise<CallReply> =>
  call(up.mcp.wire.app, 'POST', `/api/upload-link/${at(rel)}`, headers, body);

/**
 * PUT bytes to an upload link's URL with no other credential.
 *
 * @param url - The link (absolute).
 * @param bytes - The body.
 * @returns The reply.
 */
export const useLink = (url: string, bytes: Buffer): Promise<CallReply> => {
  const { pathname, search } = new URL(url);
  return call(up.mcp.wire.app, 'PUT', `${pathname}${search}`, {}, bytes);
};

/**
 * The event log's entries of one kind, newest first.
 *
 * @param kind - The kind.
 * @returns The entries.
 */
export async function eventsOf(
  kind: string,
): Promise<Record<string, unknown>[]> {
  const res = await up.mcp.wire.app.inject({
    url: '/api/events?limit=100',
    headers: adminSession(),
  });
  return res
    .json<Record<string, unknown>[]>()
    .filter((e) => e['kind'] === kind);
}

/** The parts of the config file the tests change. */
export interface ConfigFile {
  insiders: Record<string, Record<string, unknown>>;
  keys: Record<string, unknown>;
  mcp: Record<string, unknown>;
  [key: string]: unknown;
}

/**
 * Change the loaded config and load it again. Undone by the next test's
 * `apply()`.
 *
 * @param change - Changes the parsed config in place.
 */
export function patchConfig(change: (config: ConfigFile) => void): void {
  const configPath = getConfig().configPath;
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as ConfigFile;
  change(config);
  fs.writeFileSync(configPath, JSON.stringify(config));
  initConfig(configPath);
}
