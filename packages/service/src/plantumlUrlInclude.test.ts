/**
 * A URL include renders under the restricted profile (Decision 80; T30,
 * #351 finding 17): `renderDiagram`, restricted for every caller, includes
 * the C4 library from GitHub by URL. Needs Java, the bundled jar and
 * direct access to raw.githubusercontent.com; a restricted render runs
 * without the Java options that could carry a proxy, so the test probes
 * first with the same environment and skips, saying so, where Java can't
 * reach the host directly (this repository's cloud sandboxes; CI can).
 */

import { spawnSync } from 'node:child_process';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DEFAULT_JAVA, jarEnv } from './services/plantumlJar.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';
import {
  readConfigFile,
  REAL_JAR,
  realJarReady,
  useRealJar,
} from './testing/realJar.js';

const LIBRARY =
  'https://raw.githubusercontent.com/plantuml-stdlib/C4-PlantUML/v2.11.0/C4_Context.puml';

const SOURCE = `@startuml\n!pragma layout smetana\n!include ${LIBRARY}\nPerson(p, "URLMARK")\n@enduml\n`;

/**
 * Whether Java reaches the library's host with a restricted render's
 * environment: an unrestricted run that includes it.
 */
function javaReachesLibrary(): boolean {
  if (!realJarReady) return false;
  const run = spawnSync(DEFAULT_JAVA, ['-jar', REAL_JAR, '-pipe', '-tsvg'], {
    input: SOURCE,
    env: jarEnv('restricted'),
    timeout: 30_000,
  });
  return run.stdout.toString().includes('URLMARK');
}

const online = javaReachesLibrary();

let mcp: McpWire;

// Skipped where Java can't reach raw.githubusercontent.com directly.
describe.skipIf(!online)('a URL include under the restricted profile', () => {
  beforeAll(async () => {
    mcp = await startMcpWire();
    useRealJar(readConfigFile());
  }, 60_000);

  afterAll(async () => {
    await mcp.wire.close();
  });

  it('renders through renderDiagram for an MCP key', async () => {
    const res = await mcp.wire.app.inject({
      method: 'POST',
      url: '/api/render-diagram',
      headers: {
        authorization: `Bearer ${MCP_KEYS.admin}`,
        'content-type': 'application/json',
      },
      payload: JSON.stringify({
        type: 'plantuml',
        source: SOURCE,
        format: 'svg',
      }),
    });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('URLMARK');
  }, 60_000);
});
