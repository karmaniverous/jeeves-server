/**
 * `renderDiagram` through the real app and the real jar (Decisions 41, 52, 61, 80): PlantUML from source or a scope-checked path, restricted for every caller (no local include, even for an unscoped insider; the standard library works), with the source, time and output limits, and 501 without Java. Needs Java and the bundled jar.
 */

import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';
import {
  readConfigFile,
  REAL_JAR,
  realJarReady,
  useRealJar,
} from './testing/realJar.js';

const SECRET = 'SECRETMARK';
const cookie = (email: string) => ({
  cookie: `jeeves_session=${createSessionCookie(email, WIRE_SESSION_SECRET)}`,
});
const ADMIN = cookie(WIRE_EMAILS.admin);
const SCOPED = cookie(WIRE_EMAILS.scoped);
const ADMIN_MCP = { authorization: `Bearer ${MCP_KEYS.admin}` };

let mcp: McpWire;
let baseConfig: Record<string, unknown>;
let secretFile: string;

/** Render with the real jar and no servers, plus `extra`. */
const configure = (extra: Record<string, unknown> = {}) => {
  useRealJar(baseConfig, extra);
};

/** POST a body to renderDiagram. */
async function render(body: object, headers: Record<string, string> = ADMIN) {
  const res = await mcp.wire.app.inject({
    method: 'POST',
    url: '/api/render-diagram',
    headers: { ...headers, 'content-type': 'application/json' },
    payload: JSON.stringify(body),
  });
  const json: { code?: string; message?: string } = String(
    res.headers['content-type'],
  ).includes('json')
    ? res.json()
    : {};
  return { res, code: json.code, message: json.message };
}

const puml = (line: string) => `@startuml\n${line}\nA -> B : OKMARK\n@enduml\n`;

describe.skipIf(!realJarReady)('renderDiagram (real jar)', () => {
  beforeAll(async () => {
    mcp = await startMcpWire();
    baseConfig = readConfigFile();
    const at = (rel: string) =>
      path.join(mcp.wire.contentDir, ...rel.split('/'));
    secretFile = at('private/secret.iuml');
    fs.writeFileSync(secretFile, `Alice -> Bob : ${SECRET}\n`);
    fs.writeFileSync(at('public/flow.puml'), puml(''));
  }, 60_000);

  beforeEach(() => {
    configure();
  });

  afterAll(async () => {
    await mcp.wire.close();
  });

  it('renders source to SVG, sandboxed, and to PNG by default', async () => {
    const svg = await render({
      type: 'plantuml',
      source: puml(''),
      format: 'svg',
    });
    expect(svg.res.statusCode).toBe(200);
    expect(svg.res.headers['content-type']).toBe('image/svg+xml');
    expect(svg.res.headers['content-security-policy']).toBe('sandbox');
    expect(svg.res.body).toContain('OKMARK');
    const png = await render({ type: 'plantuml', source: puml('') });
    expect(png.res.headers['content-type']).toBe('image/png');
    expect(png.res.rawPayload.subarray(1, 4).toString()).toBe('PNG');
  }, 60_000);

  it('never includes a local file, even for an unscoped insider; the standard library works', async () => {
    const local = await render({
      type: 'plantuml',
      source: puml(`!include ${secretFile}`),
      format: 'svg',
    });
    expect(local.res.body).not.toContain(SECRET);
    // Refused, with PlantUML's message: not a picture of the error (#351
    // finding 25).
    expect([local.res.statusCode, local.code]).toEqual([
      400,
      'SERVER_INVALID_REQUEST',
    ]);
    expect(local.message).toContain(`cannot include ${secretFile}`);
    const stdlib = await render({
      type: 'plantuml',
      // Smetana: PlantUML's own layout, so no Graphviz is needed (CI has none).
      source: puml(
        '!pragma layout smetana\n!include <C4/C4_Context>\nPerson(p, "STDMARK")',
      ),
      format: 'svg',
    });
    expect(stdlib.res.body).toContain('STDMARK');
    // A real diagram, not PlantUML's error image (which lists the source).
    expect(stdlib.res.body).not.toContain('>@startuml<');
  }, 60_000);

  it('refuses a same-folder relative include in a file it renders (#351 finding 17)', async () => {
    fs.writeFileSync(
      path.join(mcp.wire.contentDir, 'public', 'sibling.iuml'),
      `Alice -> Bob : ${SECRET}\n`,
    );
    fs.writeFileSync(
      path.join(mcp.wire.contentDir, 'public', 'same.puml'),
      puml('!include sibling.iuml'),
    );
    for (const headers of [ADMIN, ADMIN_MCP]) {
      const same = await render(
        {
          type: 'plantuml',
          path: `${mcp.wire.rootUrl}/public/same.puml`,
          format: 'svg',
        },
        headers,
      );
      expect([same.res.statusCode, same.code]).toEqual([
        400,
        'SERVER_INVALID_REQUEST',
      ]);
      expect(same.res.body).not.toContain(SECRET);
    }
  }, 60_000);

  it('renders a file the caller may read, and refuses one it may not', async () => {
    const flow = `${mcp.wire.rootUrl}/public/flow.puml`;
    const ok = await render(
      { type: 'plantuml', path: flow, format: 'svg' },
      SCOPED,
    );
    expect(ok.res.statusCode).toBe(200);
    expect(ok.res.body).toContain('OKMARK');
    const out = await render(
      { type: 'plantuml', path: `${mcp.wire.rootUrl}/private/secret.iuml` },
      SCOPED,
    );
    expect([out.res.statusCode, out.code]).toEqual([
      403,
      'SERVER_OUT_OF_SCOPE',
    ]);
    expect(
      (
        await render({
          type: 'plantuml',
          path: `${mcp.wire.rootUrl}/nope.puml`,
        })
      ).code,
    ).toBe('SERVER_NOT_FOUND');
    expect(
      (await render({ type: 'plantuml', path: `${mcp.wire.rootUrl}/public` }))
        .code,
    ).toBe('SERVER_NOT_A_FILE');
    expect(
      (
        await render({
          type: 'plantuml',
          path: `${mcp.wire.rootUrl}/public/../private/secret.iuml`,
        })
      ).code,
    ).toBe('SERVER_INVALID_PATH');
  }, 60_000);

  it("includes no local file through an unscoped insider's MCP key, though it may read the file", async () => {
    const direct = await mcp.wire.app.inject({
      url: `/api/file${mcp.wire.rootUrl}/private/secret.iuml`,
      headers: ADMIN_MCP,
    });
    expect(direct.statusCode).toBe(200);
    const res = await render(
      {
        type: 'plantuml',
        source: puml(`!include ${secretFile}`),
        format: 'svg',
      },
      ADMIN_MCP,
    );
    expect(res.res.body).not.toContain(SECRET);
    const ok = await render(
      { type: 'plantuml', source: puml(''), format: 'svg' },
      ADMIN_MCP,
    );
    expect(ok.res.statusCode).toBe(200);
  }, 60_000);

  it('takes exactly one of path and source', async () => {
    for (const body of [
      { type: 'plantuml' },
      { type: 'plantuml', source: puml(''), path: '/x/y.puml' },
    ])
      expect((await render(body)).res.statusCode).toBe(400);
  });

  it('answers 413 for a source or an output over its limit', async () => {
    configure({ diagrams: { render: { maxSourceBytes: 10 } } });
    const big = await render({ type: 'plantuml', source: puml('') });
    expect([big.res.statusCode, big.code]).toEqual([413, 'SERVER_TOO_LARGE']);
    configure({ mcp: { ...(baseConfig.mcp as object), maxImageBytes: 50 } });
    const large = await render({ type: 'plantuml', source: puml('') });
    expect([large.res.statusCode, large.code]).toEqual([
      413,
      'SERVER_TOO_LARGE',
    ]);
  }, 60_000);

  it('answers 501 without Java, and 502 when the time limit ends the render', async () => {
    configure({
      plantuml: {
        jarPath: REAL_JAR,
        javaPath: path.join(mcp.wire.dir, 'no-java', 'java'),
        servers: [],
      },
    });
    const noJava = await render({ type: 'plantuml', source: puml('') });
    expect([noJava.res.statusCode, noJava.code]).toEqual([
      501,
      'SERVER_NOT_CONFIGURED',
    ]);
    configure({ diagrams: { render: { timeoutMs: 1 } } });
    const slow = await render({ type: 'plantuml', source: puml('') });
    expect([slow.res.statusCode, slow.code]).toEqual([
      502,
      'SERVER_EXPORT_FAILED',
    ]);
    expect(slow.message).toContain('longer than 1 ms');
  }, 60_000);

  it('answers 503 for Mermaid without Chrome', async () => {
    const res = await render({ type: 'mermaid', source: 'graph LR\nA-->B' });
    expect([res.res.statusCode, res.code]).toEqual([
      503,
      'SERVER_CHROME_UNAVAILABLE',
    ]);
  });
});
