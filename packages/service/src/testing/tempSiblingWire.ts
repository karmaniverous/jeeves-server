/**
 * The fixture of the temporary-sibling tests (Decision 118): the MCP wire app with a folder `reach` holding a file, its temporary sibling, a parked entry, and a subfolder `box` with a temporary file and a copy's temporary folder, made afresh for each test. Test support.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, beforeEach } from 'vitest';

import { type McpWire, startMcpWire } from './mcpWire.js';
import { call, type CallHeaders, type CallReply } from './wireCalls.js';

/** A temporary sibling of `note.md`. */
export const TEMP = '.note.md.jeeves-tmp-0a1b2c';
/** An entry a case-only rename parked. */
export const PARKED = '.note.md.jeeves-tmp-keep-0a1b2c';
/** A copy's temporary folder. */
export const TEMP_DIR = '.copy.jeeves-tmp-ffee00';

/** The running fixture: set by {@link useReachFixture}'s hooks. */
export const reach = { mcp: undefined as unknown as McpWire, folder: '' };

/** Register the hooks that start the app once and remake `reach` per test. */
export function useReachFixture(): void {
  beforeAll(async () => {
    reach.mcp = await startMcpWire();
  });
  afterAll(async () => {
    await reach.mcp.wire.close();
  });
  beforeEach(() => {
    const folder = path.join(reach.mcp.wire.contentDir, 'reach');
    reach.folder = folder;
    fs.rmSync(folder, { recursive: true, force: true });
    fs.mkdirSync(path.join(folder, 'box', TEMP_DIR), { recursive: true });
    fs.mkdirSync(path.join(folder, 'dest'));
    fs.writeFileSync(path.join(folder, 'note.md'), `# Note\n\n[t](${TEMP})\n`);
    fs.writeFileSync(path.join(folder, TEMP), '# Secret draft\n');
    fs.writeFileSync(path.join(folder, PARKED), '# Parked\n');
    fs.writeFileSync(path.join(folder, 'box', 'a.md'), 'a');
    fs.writeFileSync(path.join(folder, 'box', TEMP), 'draft');
    fs.writeFileSync(path.join(folder, 'box', TEMP_DIR, 'inner.md'), 'inner');
  });
}

/** Browse path (no leading slash) of a path under the test folder. */
export const at = (rel: string): string =>
  `${reach.mcp.wire.rootUrl.slice(1)}/reach/${rel}`.replace(/\/$/, '');

/** Send a request to the fixture's app ({@link call}). */
export const send = (
  method: Parameters<typeof call>[1],
  url: string,
  headers?: CallHeaders,
  payload?: object,
): Promise<CallReply> =>
  call(reach.mcp.wire.app, method, url, headers, payload);

/** How a temporary sibling answers as a target. */
export const NOT_FOUND = [404, 'SERVER_NOT_FOUND'];
/** How a temporary sibling's name answers for a new entry. */
export const RESERVED = [400, 'SERVER_INVALID_REQUEST'];
/** Status and code of a reply. */
export const outcome = (reply: CallReply) => [reply.status, reply.code];
