/**
 * A URL include renders under the restricted profile (Decision 80; T30,
 * #351 finding 17): `renderDiagram`, restricted for every caller, fetches a
 * library by URL. Nothing leaves the machine: PlantUML refuses a URL whose
 * host is an IP address or resolves to this machine, so Java gets a hosts
 * file that names a public address and a web proxy, the test's own, that
 * serves the library. Both go in on Java's command line, as a restricted
 * render drops the environment variables that could carry them. Needs Java
 * and the bundled jar.
 */

import type * as ChildProcess from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';
import { readConfigFile, realJarReady, useRealJar } from './testing/realJar.js';

const java = vi.hoisted(() => ({ options: [] as string[] }));

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof ChildProcess>();
  return {
    ...actual,
    execFile: (
      file: string,
      args: string[],
      options: ChildProcess.ExecFileOptions,
      done: Parameters<typeof ChildProcess.execFile>[3],
    ) => actual.execFile(file, [...java.options, ...args], options, done),
  };
});

const LIBRARY_HOST = 'library.example.com';

const LIBRARY = `http://${LIBRARY_HOST}/people.puml`;

const LIBRARY_SOURCE = `!procedure Person($alias, $label)
rectangle "$label" as $alias
!endprocedure
`;

const SOURCE = `@startuml\n!pragma layout smetana\n!include ${LIBRARY}\nPerson(p, "URLMARK")\n@enduml\n`;

let mcp: McpWire;
let web: http.Server;
let dir: string;

describe.skipIf(!realJarReady)(
  'a URL include under the restricted profile',
  () => {
    beforeAll(async () => {
      web = http.createServer((req, res) => {
        // A proxied request names the whole URL.
        res.statusCode = req.url === LIBRARY ? 200 : 404;
        res.end(req.url === LIBRARY ? LIBRARY_SOURCE : '');
      });
      await new Promise<void>((resolve) => {
        web.listen(0, '127.0.0.1', resolve);
      });
      const { port } = web.address() as AddressInfo;
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plantuml-url-'));
      const hosts = path.join(dir, 'hosts');
      // An address reserved for documentation: public, and nobody's.
      fs.writeFileSync(hosts, `203.0.113.1 ${LIBRARY_HOST}\n`);
      java.options = [
        `-Djdk.net.hosts.file=${hosts}`,
        '-Dhttp.proxyHost=127.0.0.1',
        `-Dhttp.proxyPort=${String(port)}`,
      ];
      mcp = await startMcpWire();
      useRealJar(readConfigFile());
    }, 60_000);

    afterAll(async () => {
      await mcp.wire.close();
      web.close();
      fs.rmSync(dir, { recursive: true, force: true });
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
      // A refusal's body says why, so it is compared as well.
      expect(res.body).toContain('URLMARK');
      expect(res.statusCode).toBe(200);
    }, 60_000);
  },
);
