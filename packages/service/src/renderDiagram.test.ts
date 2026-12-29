import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import { type McpWire, startMcpWire } from './testing/mcpWire.js';
import { readConfigFile, realJarReady, useRealJar } from './testing/realJar.js';

const SECRET = 'SECRETMARK';
const cookie = (email: string) => ({
  cookie: `jeeves_session=${createSessionCookie(email, WIRE_SESSION_SECRET)}`,
});
const ADMIN = cookie(WIRE_EMAILS.admin);
const SCOPED = cookie(WIRE_EMAILS.scoped);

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

  it(
    'never includes a local file, even for an unscoped insider; the standard library works',
    {
      meta: {
        harm: 'access',
        catches: 'A diagram given as text reads a file from the host.',
      },
      timeout: 60_000,
    },
    async () => {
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
    },
  );

  it(
    'renders a file the caller may read, and refuses one it may not',
    {
      meta: {
        harm: 'access',
        catches: 'A diagram file can be drawn by someone who may not read it.',
      },
      timeout: 60_000,
    },
    async () => {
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
    },
  );
});
