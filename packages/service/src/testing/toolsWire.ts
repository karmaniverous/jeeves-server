/**
 * The fixture of the jeeves-tools route tests (spec 3.22 Designs 3 to 6): the MCP wire app with `jeeves-admin` and a stand-in jeeves-tools offered, two insiders and two machine keys more (one of each allowed only `/jeeves-tools/**`, and one of each allowed everything but it), and requests as each caller. Test support.
 *
 * @packageDocumentation
 */

import path from 'node:path';

import {
  computeInsiderKey,
  computeMcpKey,
} from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, beforeEach } from 'vitest';

import { createSessionCookie } from '../auth/session.js';
import { getConfig } from '../config/index.js';
import {
  type AdminPlugin,
  setAdminPlugin,
} from '../services/claude/adminPlugin.js';
import {
  WIRE_EMAILS,
  WIRE_SEEDS,
  WIRE_SESSION_SECRET,
} from '../test/wire/wireFixture.js';
import { type McpWire, startMcpWire } from './mcpWire.js';
import { startToolsOffer, writeToolsPackage } from './toolsPackage.js';
import { patchConfig } from './uploadWire.js';
import type { CallHeaders } from './wireCalls.js';

/** An insider allowed only `/jeeves-tools/**`. */
export const TOOLS_ONLY_EMAIL = 'tools-only@wire.test';
/** An insider allowed everything but `/jeeves-tools`. */
export const NO_TOOLS_EMAIL = 'no-tools@wire.test';

const TOOLS_ONLY = { allow: ['/jeeves-tools/**'] };
const NO_TOOLS = { deny: ['/jeeves-tools/**'] };

/** The added machine keys' seeds. */
const KEY_SEEDS = { ci: 'wire-seed-ci-key', noTools: 'wire-seed-no-tools-key' };

/** A session cookie. */
export const sessionOf = (email: string): CallHeaders => ({
  cookie: `jeeves_session=${createSessionCookie(email, WIRE_SESSION_SECRET)}`,
});

/** A bearer token. */
export const bearer = (token: string): CallHeaders => ({
  authorization: `Bearer ${token}`,
});

/** Machine keys, as the insider key a caller sends. */
export const MACHINE = {
  ci: computeInsiderKey(KEY_SEEDS.ci),
  noTools: computeInsiderKey(KEY_SEEDS.noTools),
  unscoped: computeInsiderKey(WIRE_SEEDS.primary),
  scopedElsewhere: computeInsiderKey(WIRE_SEEDS.scopedKey),
  internal: computeInsiderKey(WIRE_SEEDS.internal),
};

/** The added insiders' MCP keys. */
export const TOOLS_MCP = {
  toolsOnly: computeMcpKey('wire-mcp-seed-tools-only'),
  noTools: computeMcpKey('wire-mcp-seed-no-tools'),
};

/** The running fixture: set by {@link useToolsFixture}'s hooks. */
export const tools = {
  mcp: undefined as unknown as McpWire,
  plugin: undefined as unknown as AdminPlugin,
  /** The versioned names of the files offered. */
  zip: '',
  tgz: '',
};

/** Register the hooks that start the app and the offer once, and reset the config and the offer per test. */
export function useToolsFixture(): void {
  beforeAll(async () => {
    tools.mcp = await startMcpWire();
    const { dir } = tools.mcp.wire;
    tools.plugin = await startToolsOffer(
      { ...getConfig(), eventQueuePath: path.join(dir, 'queue.jsonl') },
      writeToolsPackage(path.join(dir, 'jeeves-tools-package')),
    );
    tools.zip = tools.plugin.file('jeeves-admin.zip')?.name ?? '';
    tools.tgz = tools.plugin.file('jeeves-tools.tgz')?.name ?? '';
  });
  afterAll(async () => {
    setAdminPlugin(undefined);
    await tools.mcp.wire.close();
  });
  beforeEach(() => {
    tools.mcp.wire.reset();
    tools.mcp.apply();
    setAdminPlugin(tools.plugin);
    patchConfig((config) => {
      Object.assign(config.insiders, {
        [TOOLS_ONLY_EMAIL]: {
          seed: 'wire-seed-tools-only',
          mcpSeed: 'wire-mcp-seed-tools-only',
          scopes: TOOLS_ONLY,
        },
        [NO_TOOLS_EMAIL]: {
          seed: 'wire-seed-no-tools',
          mcpSeed: 'wire-mcp-seed-no-tools',
          scopes: NO_TOOLS,
        },
      });
      Object.assign(config.keys, {
        ci: { key: KEY_SEEDS.ci, scopes: TOOLS_ONLY },
        noTools: { key: KEY_SEEDS.noTools, scopes: NO_TOOLS },
      });
    });
  });
}

/** Sessions of the insiders with access and without. */
export const SESSIONS = {
  admin: () => sessionOf(WIRE_EMAILS.admin),
  toolsOnly: () => sessionOf(TOOLS_ONLY_EMAIL),
  noTools: () => sessionOf(NO_TOOLS_EMAIL),
  /** Allowed another path only. */
  elsewhere: () => sessionOf(WIRE_EMAILS.scoped),
};
