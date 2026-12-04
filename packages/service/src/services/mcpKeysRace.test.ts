/**
 * Creating an MCP key on first use writes nothing when the config file
 * already holds a seed the running config hasn't loaded (a second tab, a
 * write by hand): the check runs under the config lock, and the key
 * returned is the file's.
 */

import fs from 'node:fs';

import { computeMcpKey } from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { getConfig } from '../config/index.js';
import { startWireApp, type WireApp } from '../test/wire/wireApp.js';
import { WIRE_EMAILS } from '../test/wire/wireFixture.js';
import { createMcpKey, readMcpKey } from './mcpKeys.js';

let wire: WireApp;

beforeAll(async () => {
  wire = await startWireApp();
});

afterAll(async () => {
  await wire.close();
});

describe('createMcpKey', () => {
  it("keeps a seed already in the file, even one the running config hasn't loaded", async () => {
    const { configPath } = getConfig();
    const file = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
      insiders: Record<string, Record<string, unknown>>;
    };
    file.insiders[WIRE_EMAILS.admin].mcpSeed = 'seed-from-elsewhere';
    fs.writeFileSync(configPath, JSON.stringify(file));
    expect(readMcpKey(WIRE_EMAILS.admin).key).toBeNull();

    const created = await createMcpKey(WIRE_EMAILS.admin);
    expect(created).toEqual({
      key: computeMcpKey('seed-from-elsewhere'),
      createdAt: null,
    });
    const after = JSON.parse(
      fs.readFileSync(configPath, 'utf8'),
    ) as typeof file;
    expect(after.insiders[WIRE_EMAILS.admin].mcpSeed).toBe(
      'seed-from-elsewhere',
    );
  });
});
