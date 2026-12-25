/**
 * The wire app with MCP keys (3.17 T8): the wire config plus an MCP seed for the unscoped insider, the scoped insider and the insider without a login seed, a fourth insider who may see everything but a few denied paths (`private/`, the config file and the diagram cache), and (on Linux) a root over the whole temp directory, so the config file and the diagram cache lie inside a root as they do on a host that serves every drive. Test-only.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import { computeMcpKey } from '@karmaniverous/jeeves-server-core';

import { getConfig, initConfig } from '../config/index.js';
import { startWireApp, type WireApp } from '../test/wire/wireApp.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from '../test/wire/wireFixture.js';
import { getRoots, rootUrlOf } from '../util/platform.js';

/** MCP seeds by insider role. */
const MCP_SEEDS = {
  admin: 'wire-mcp-seed-admin',
  scoped: 'wire-mcp-seed-scoped',
  noSeed: 'wire-mcp-seed-no-login-seed',
  denied: 'wire-mcp-seed-denied',
} as const;

/** The MCP key of each insider role. */
export const MCP_KEYS = {
  admin: computeMcpKey(MCP_SEEDS.admin),
  scoped: computeMcpKey(MCP_SEEDS.scoped),
  noSeed: computeMcpKey(MCP_SEEDS.noSeed),
  denied: computeMcpKey(MCP_SEEDS.denied),
} as const;

/** The insider whose scopes only deny ({@link startMcpWire}). */
export const DENIED_EMAIL = 'denied@wire.test';

/**
 * A reply's JSON body, or an empty object when it isn't JSON (`raw`).
 *
 * @param res - The reply.
 * @returns The body.
 */
export const jsonBody = <T extends object>(res: {
  headers: Record<string, unknown>;
  json: () => unknown;
}): Partial<T> =>
  String(res.headers['content-type']).includes('json')
    ? (res.json() as Partial<T>)
    : {};

/**
 * Reload the loaded config without a public origin: no `publicUrl`, and
 * key sign-in only (the other sign-in modes and OAuth need one). Undone by
 * the next `apply()`.
 *
 * @param trustProxyHeaders - Set `trustProxyHeaders`, so request headers
 *   give the origin where they may.
 */
export function dropPublicOrigin(trustProxyHeaders = false): void {
  const configPath = getConfig().configPath;
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Record<
    string,
    unknown
  >;
  delete config.publicUrl;
  delete config.oauth;
  config.auth = { modes: ['keys'], sessionSecret: WIRE_SESSION_SECRET };
  if (trustProxyHeaders) config.trustProxyHeaders = true;
  fs.writeFileSync(configPath, JSON.stringify(config));
  initConfig(configPath);
}

/** The wire app with MCP keys, and the browse paths of the server's own files. */
export interface McpWire {
  /** The wire app. */
  wire: WireApp;
  /** Browse path of the config file the service loaded. */
  configUrl: string;
  /** Browse path of the diagram cache folder. */
  diagramCacheUrl: string;
  /** Browse path of the folder holding the config file. */
  configDirUrl: string;
  /** Reload the MCP config (after `wire.reset()`). */
  apply: () => void;
}

/**
 * Start the wire app and switch its config to the MCP one.
 *
 * @returns The app and paths; `wire.close()` after the tests.
 */
export async function startMcpWire(): Promise<McpWire> {
  const wire = await startWireApp();
  const configPath = getConfig().configPath;
  const original = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
    insiders: Record<string, Record<string, unknown>>;
    roots: Record<string, string>;
  };
  const insiders = original.insiders;
  const config = {
    ...original,
    roots: { ...original.roots, wirebase: wire.dir },
    insiders: {
      ...insiders,
      [WIRE_EMAILS.admin]: {
        ...insiders[WIRE_EMAILS.admin],
        mcpSeed: MCP_SEEDS.admin,
      },
      [WIRE_EMAILS.scoped]: {
        ...insiders[WIRE_EMAILS.scoped],
        mcpSeed: MCP_SEEDS.scoped,
      },
      [WIRE_EMAILS.noSeed]: { mcpSeed: MCP_SEEDS.noSeed },
      [DENIED_EMAIL]: {
        seed: 'wire-seed-denied-insider',
        mcpSeed: MCP_SEEDS.denied,
        deny: [] as string[],
      },
    },
  };
  const apply = () => {
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
    initConfig(configPath);
  };
  apply();
  const roots = getRoots(getConfig().roots);
  const urlOf = (fsPath: string): string => {
    const url = rootUrlOf(fsPath, roots);
    if (url === null) throw new Error(`no root holds ${fsPath}`);
    return url;
  };
  const configUrl = urlOf(configPath);
  const diagramCacheUrl = urlOf(path.join(wire.dir, 'diagram-cache'));
  // Spelt once the roots are loaded: the config file lies under one.
  config.insiders[DENIED_EMAIL].deny = [
    `${wire.rootUrl}/private/**`,
    configUrl,
    `${diagramCacheUrl}/**`,
  ];
  apply();
  return {
    wire,
    configUrl,
    configDirUrl: urlOf(path.dirname(configPath)),
    diagramCacheUrl,
    apply,
  };
}
