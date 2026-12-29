import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { RESTRICTED_RENDER_HEADER } from './services/renderPolicy.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';
import { readConfigFile, realJarReady, useRealJar } from './testing/realJar.js';

/** The text only a render that read the included file shows. */
const SECRET = 'SECRETMARK';

let mcp: McpWire;

const cookie = (email: string) => ({
  cookie: `jeeves_session=${createSessionCookie(email, WIRE_SESSION_SECRET)}`,
});
const bearer = (key: string) => ({ authorization: `Bearer ${key}` });
const ADMIN = cookie(WIRE_EMAILS.admin);
const SCOPED = cookie(WIRE_EMAILS.scoped);
const ADMIN_MCP = bearer(MCP_KEYS.admin);
const SCOPED_MCP = bearer(MCP_KEYS.scoped);

/** GET a URL; the reply's body as text. */
async function body(url: string, headers: Record<string, string> = {}) {
  const res = await mcp.wire.app.inject({ method: 'GET', url, headers });
  expect(res.statusCode).toBe(200);
  return res.body;
}

// Skipped without Java or the jar (a host that renders through servers).
describe.skipIf(!realJarReady)('PlantUML render policy (real jar)', () => {
  beforeAll(async () => {
    mcp = await startMcpWire();
    // The bundled jar, and no server to fall back on.
    useRealJar(readConfigFile());
    const at = (rel: string) =>
      path.join(mcp.wire.contentDir, ...rel.split('/'));
    const included = at('included.iuml');
    fs.writeFileSync(included, `Alice -> Bob : ${SECRET}\n`);
    fs.writeFileSync(
      at('public/abs.puml'),
      `@startuml\n!include ${included}\n@enduml\n`,
    );
    fs.writeFileSync(
      at('public/rel.puml'),
      '@startuml\n!include ../included.iuml\n@enduml\n',
    );
    // A same-folder relative include (T30, #351 finding 17).
    fs.writeFileSync(at('public/sibling.iuml'), `Alice -> Bob : ${SECRET}\n`);
    fs.writeFileSync(
      at('public/same.puml'),
      '@startuml\n!include sibling.iuml\n@enduml\n',
    );
    fs.writeFileSync(
      at('public/computed.puml'),
      '@startuml\n!$d = ".."\n!include $d/included.iuml\n@enduml\n',
    );
    fs.writeFileSync(
      at('public/embedded.md'),
      '# E\n\n```plantuml\n@startuml\n!include ../included.iuml\n@enduml\n```\n',
    );
  }, 60_000);

  afterAll(async () => {
    await mcp.wire.close();
  });

  const file = (name: string) => `/api/file${mcp.wire.rootUrl}/public/${name}`;
  const html = async (name: string, headers: Record<string, string>) =>
    (JSON.parse(await body(file(name), headers)) as { html: string }).html;

  it.each(['abs.puml', 'rel.puml', 'same.puml', 'computed.puml'])(
    'renders %s with the include for a session, scoped or not, and never for an MCP key, whichever renders first',
    {
      meta: {
        harm: 'access',
        catches:
          'A diagram drawn for Claude, or its cached copy, includes a file that Claude may not read.',
      },
      timeout: 60_000,
    },
    async (name) => {
      expect(await html(name, ADMIN_MCP)).not.toContain(SECRET);
      expect(await html(name, SCOPED)).toContain(SECRET);
      expect(await html(name, ADMIN)).toContain(SECRET);
      // A cached unrestricted render is not served to an MCP key either.
      expect(await html(name, SCOPED_MCP)).not.toContain(SECRET);
    },
  );

  it(
    'never renders a diagram an MCP key registered with the include, whoever fetches its hash',
    {
      meta: {
        harm: 'access',
        catches:
          'A diagram that Claude wrote includes a local file when somebody with more rights looks at it.',
      },
      timeout: 60_000,
    },
    async () => {
      // The MCP key reads the document back unrendered: its diagram is
      // registered under the MCP key's (restricted) policy.
      const page = await html('embedded.md', ADMIN_MCP);
      const hash = /data-diagram-hash="([a-f0-9]{64})"/.exec(page)?.[1];
      const url = `/api/diagram/plantuml/${String(hash)}.svg`;
      // Fetched with no credential (the public route), or by a session.
      expect(await body(url)).not.toContain(SECRET);
      expect(await body(url, ADMIN)).not.toContain(SECRET);
      // A session's view registers its own hash, which the MCP key never sees.
      const sessionPage = await html('embedded.md', ADMIN);
      expect(sessionPage).not.toContain(String(hash));
    },
  );

  it(
    "renders an exporter's page without the include when an MCP caller asked, signed in as anyone",
    {
      meta: {
        harm: 'access',
        catches:
          'A PDF made for Claude holds a file that a diagram includes and Claude may not read.',
      },
      timeout: 60_000,
    },
    async () => {
      const headers = { ...ADMIN, [RESTRICTED_RENDER_HEADER]: '1' };
      expect(
        await html('embedded.md?render_diagrams=1', headers),
      ).not.toContain(SECRET);
    },
  );
});
