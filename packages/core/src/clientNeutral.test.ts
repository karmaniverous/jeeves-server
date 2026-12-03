/**
 * Core is client-neutral: no source module names a client's tools (`server_*`) or carries a client's skill text, so a new client (another plugin, another agent host) never needs a core change unless it adds generic functionality. Text written for one client lives in that client's package; what the MCP endpoint gives MCP clients lives in `@karmaniverous/jeeves-server-mcp`.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

import * as root from './index.js';

const SRC = fileURLToPath(new URL('.', import.meta.url));

/** Every non-test source module under src, relative to it. */
const sources = (readdirSync(SRC, { recursive: true }) as string[]).filter(
  (f) => f.endsWith('.ts') && !f.endsWith('.test.ts'),
);

it('names no client tool in any source module', () => {
  const offenders = sources.filter((f) =>
    /\bserver_[a-z_]+\b/.test(readFileSync(join(SRC, f), 'utf8')),
  );
  expect(offenders).toEqual([]);
});

it('exports no client text', () => {
  expect(
    Object.keys(root).filter((name) =>
      /SKILL|GUIDE|INSTRUCTIONS|TOOL/.test(name),
    ),
  ).toEqual([]);
});
