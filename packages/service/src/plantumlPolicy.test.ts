/**
 * The PlantUML render policy through the real app and the real jar (Decisions 52, 60, 71): a scoped caller's render can't include a file outside its scopes, by absolute path or by `..`, in a diagram file, an embedded diagram, the diagram route or `exportPlantUml`; an unscoped insider's renders include it as before 3.17; a render made for one never reaches the other; and an export page's policy token is honoured only as issued. Needs Java and the bundled jar.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { computeInsiderKey } from '@karmaniverous/jeeves-server-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { getConfig, initConfig } from './config/index.js';
import { issueRenderPolicyToken } from './services/renderPolicyTokens.js';
import { startWireApp, type WireApp } from './test/wire/wireApp.js';
import {
  WIRE_EMAILS,
  WIRE_SEEDS,
  WIRE_SESSION_SECRET,
} from './test/wire/wireFixture.js';

/** Java runs and the jar the postinstall script fetches is there. */
const JAR = path.resolve(import.meta.dirname, '..', 'vendor', 'plantuml.jar');
const jarReady =
  fs.existsSync(JAR) && spawnSync('java', ['-version']).status === 0;

/** The text only a render that read the secret include shows. */
const SECRET = 'SECRETMARK';

let wire: WireApp;
let secretFile: string;

const cookie = (email: string) => ({
  cookie: `jeeves_session=${createSessionCookie(email, WIRE_SESSION_SECRET)}`,
});
const ADMIN = cookie(WIRE_EMAILS.admin);
const SCOPED = cookie(WIRE_EMAILS.scoped);

/** GET a URL; the reply's body as text. */
async function body(url: string, headers: Record<string, string> = {}) {
  const res = await wire.app.inject({ method: 'GET', url, headers });
  expect(res.statusCode).toBe(200);
  return res.body;
}

// Skipped without Java or the jar (a host that renders through servers).
describe.skipIf(!jarReady)('PlantUML render policy (real jar)', () => {
  beforeAll(async () => {
    wire = await startWireApp();
    // The bundled jar, and no server to fall back on.
    const { configPath } = getConfig();
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as object;
    fs.writeFileSync(
      configPath,
      JSON.stringify({ ...config, plantuml: { jarPath: JAR, servers: [] } }),
    );
    initConfig(configPath);
    const at = (rel: string) => path.join(wire.contentDir, ...rel.split('/'));
    secretFile = at('private/secret.iuml');
    fs.writeFileSync(secretFile, `Alice -> Bob : ${SECRET}\n`);
    fs.writeFileSync(
      at('public/abs.puml'),
      `@startuml\n!include ${secretFile}\n@enduml\n`,
    );
    fs.writeFileSync(
      at('public/rel.puml'),
      '@startuml\n!include ../private/secret.iuml\n@enduml\n',
    );
    fs.writeFileSync(
      at('public/computed.puml'),
      '@startuml\n!$d = ".."\n!include $d/private/secret.iuml\n@enduml\n',
    );
    fs.writeFileSync(
      at('public/embedded.md'),
      '# E\n\n```plantuml\n@startuml\n!include ../private/secret.iuml\n@enduml\n```\n',
    );
  }, 60_000);

  afterAll(async () => {
    await wire.close();
  });

  const file = (name: string) => `/api/file${wire.rootUrl}/public/${name}`;
  const html = async (name: string, headers: Record<string, string>) =>
    (JSON.parse(await body(file(name), headers)) as { html: string }).html;

  it.each(['abs.puml', 'rel.puml', 'computed.puml'])(
    'renders %s with the include for an unscoped insider, without it for a scoped one, whichever renders first',
    async (name) => {
      expect(await html(name, ADMIN)).toContain(SECRET);
      expect(await html(name, SCOPED)).not.toContain(SECRET);
      // The other order, on a fresh render: nothing is shared.
      expect(await html(name, ADMIN)).toContain(SECRET);
    },
    60_000,
  );

  it('renders an embedded diagram under each caller of the diagram route', async () => {
    const page = await html('embedded.md', SCOPED);
    const hash = /data-diagram-hash="([a-f0-9]{64})"/.exec(page)?.[1];
    expect(hash).toBeDefined();
    const url = `/api/diagram/plantuml/${String(hash)}.svg`;
    expect(await body(url, ADMIN)).toContain(SECRET);
    expect(await body(url, SCOPED)).not.toContain(SECRET);
    // A share-link viewer reaches the route with no credential: narrowest.
    expect(await body(url)).not.toContain(SECRET);
    const res = await wire.app.inject({ method: 'GET', url, headers: ADMIN });
    expect(res.headers['cache-control']).toBe('private, no-store');
  }, 60_000);

  it("applies the requester's policy to exportPlantUml", async () => {
    const url = `/api/plantuml-export${wire.rootUrl}/public/rel.puml`;
    expect(await body(url, SCOPED)).not.toContain(SECRET);
    expect(await body(url, ADMIN)).toContain(SECRET);
  }, 60_000);

  it("renders an export page's diagrams under its token, narrowest when unknown", async () => {
    const k = computeInsiderKey(WIRE_SEEDS.internal);
    const page = (query: string) =>
      body(`${file('embedded.md')}?k=${k}&render_diagrams=1${query}`).then(
        (text) => (JSON.parse(text) as { html: string }).html,
      );
    const restricted = issueRenderPolicyToken('restricted', 60_000);
    const unrestricted = issueRenderPolicyToken('unrestricted', 60_000);
    expect(await page(`&renderPolicy=${restricted}`)).not.toContain(SECRET);
    expect(await page(`&renderPolicy=${unrestricted}`)).toContain(SECRET);
    expect(await page(`&renderPolicy=${'f'.repeat(64)}`)).not.toContain(SECRET);
    // A scoped caller's own token is ignored: its scopes decide.
    expect(
      await html(
        `embedded.md?render_diagrams=1&renderPolicy=${unrestricted}`,
        SCOPED,
      ),
    ).not.toContain(SECRET);
  }, 60_000);
});
