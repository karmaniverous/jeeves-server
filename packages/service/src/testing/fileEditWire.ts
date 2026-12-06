/**
 * The fixture of the `fileEdit` route tests: the MCP wire app, reset for each test, with a CRLF Markdown file `edit.md` in the content root, a helper that posts an edit and one that reads the `file_edited` events. Test support.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import type { fileEditResponseSchema } from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import type { z } from 'zod';

import { type McpWire, startMcpWire } from './mcpWire.js';
import { adminSession, call, type CallHeaders } from './wireCalls.js';

/** What `edit.md` holds before each test. */
export const TEXT = '# Plan\r\n\r\nalpha beta\r\ngamma\r\n';

/** The running fixture: set by {@link useEditFixture}'s hooks. */
export const wire = { mcp: undefined as unknown as McpWire, file: '' };

/** Register the hooks that start the app once and remake `edit.md` per test. */
export function useEditFixture(): void {
  beforeAll(async () => {
    wire.mcp = await startMcpWire();
  });
  afterAll(async () => {
    await wire.mcp.wire.close();
  });
  beforeEach(() => {
    wire.mcp.wire.reset();
    wire.mcp.apply();
    wire.file = path.join(wire.mcp.wire.contentDir, 'edit.md');
    fs.writeFileSync(wire.file, TEXT);
  });
}

/** The edit route's URL for a file of the content root. */
export const url = (rel = 'edit.md'): string =>
  `/api/edit-file${wire.mcp.wire.rootUrl}/${rel}`;

/** `edit.md` as it is now. */
export const read = (): string => fs.readFileSync(wire.file, 'utf8');

/** A `fileEdit` reply, or the standard error body. */
export type EditReply = z.infer<typeof fileEditResponseSchema> & {
  code: string;
  message: string;
};

/**
 * POST an edit.
 *
 * @param payload - The body.
 * @param headers - The caller (default: the admin session).
 * @param target - The URL (default: `edit.md`).
 * @returns Status, body and the body's key order.
 */
export async function edit(
  payload: object,
  headers: CallHeaders = adminSession(),
  target = url(),
) {
  const reply = await call(wire.mcp.wire.app, 'POST', target, headers, payload);
  return {
    status: reply.status,
    body: reply.body as Partial<EditReply>,
    keys: reply.keys,
  };
}

/** The `file_edited` events in the log, each from its `kind` on. */
export async function editEvents(): Promise<string[]> {
  const res = await wire.mcp.wire.app.inject({
    url: '/api/events?limit=200',
    headers: adminSession(),
  });
  return JSON.stringify(res.json()).split('"kind":"file_edited"').slice(1);
}
