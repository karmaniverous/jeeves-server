/**
 * The restricted render's jar arguments and environment on the real jar: with either platform's list separator (a lone `:` used to crash the jar on Linux), the bundled standard library renders and a local include does not, not even when `_JAVA_OPTIONS` (which wins over the command line) or `PLANTUML_*` variables in the server's environment try to widen it. Needs Java and the bundled jar.
 */

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('./config/index.js', () => ({
  getConfig: () => ({
    plantuml: { servers: [] },
    diagrams: { render: { timeoutMs: 60_000, maxConcurrent: 4 } },
  }),
}));

const { jarSecurityArgs } = await import('./services/renderPolicy.js');
const { DEFAULT_JAVA, runJar } = await import('./services/plantumlJar.js');
const { REAL_JAR, realJarReady } = await import('./testing/realJar.js');

const SECRET = 'SECRETMARK';
let dir: string;
let included: string;

/** A standard-library diagram. */
const STDLIB =
  '@startuml\n!pragma layout smetana\n!include <C4/C4_Context>\nPerson(p, "STDMARK")\n@enduml\n';

/** A diagram including the secret file (a failed include fails it all). */
const including = () => `@startuml\n!include ${included}\n@enduml\n`;

describe.skipIf(!realJarReady)('restricted jar arguments (real jar)', () => {
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jar-args-'));
    included = path.join(dir, 'secret.iuml');
    fs.writeFileSync(included, `Alice -> Bob : ${SECRET}\n`);
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it.each([';', ':'])(
    'renders the standard library and refuses a local include with "%s" lists',
    {
      meta: {
        harm: 'access',
        catches: 'A diagram reads a file from the host.',
      },
      timeout: 60_000,
    },
    async (delimiter) => {
      // The arguments as runJar builds them, with this separator.
      const render = (input: string) =>
        new Promise<string>((resolve) => {
          const child = execFile(
            DEFAULT_JAVA,
            [
              ...jarSecurityArgs('restricted', delimiter),
              '-jar',
              REAL_JAR,
              '-pipe',
              '-tsvg',
            ],
            { cwd: dir, encoding: 'utf8', timeout: 60_000 },
            (_err, stdout, stderr) => {
              resolve(stdout + stderr);
            },
          );
          child.stdin?.end(input);
        });
      const stdlib = await render(STDLIB);
      expect(stdlib).toContain('STDMARK');
      // A real diagram, not PlantUML's error image (which lists the source).
      expect(stdlib).not.toContain('>@startuml<');
      const refused = await render(including());
      expect(refused).toContain('cannot include');
      expect(refused).not.toContain(SECRET);
      expect(refused).not.toContain('IndexOutOfBounds');
    },
  );

  it(
    'ignores _JAVA_OPTIONS and PLANTUML_* that would widen it',
    {
      meta: {
        harm: 'access',
        catches:
          'A variable on the host lifts the limits on what a diagram may read.',
      },
      timeout: 60_000,
    },
    async () => {
      const widening = {
        _JAVA_OPTIONS: `-DPLANTUML_SECURITY_PROFILE=UNSECURE -Dplantuml.allowlist.path=${dir}`,
        PLANTUML_ALLOWLIST_PATH: dir,
        PLANTUML_INCLUDE_PATH: dir,
      };
      const saved = { ...process.env };
      Object.assign(process.env, widening);
      try {
        const svg = await runJar(REAL_JAR, ['-pipe', '-tsvg'], {
          cwd: dir,
          policy: 'restricted',
          input: including(),
        }).catch((err: unknown) => (err as { stdout: Buffer }).stdout);
        expect(svg.toString()).toContain('cannot include');
        expect(svg.toString()).not.toContain(SECRET);
      } finally {
        for (const name of Object.keys(widening))
          // Put back what was there before, remove what wasn't.
          if (name in saved) process.env[name] = saved[name];
          else Reflect.deleteProperty(process.env, name);
      }
    },
  );
});
