/**
 * The restricted render's environment on the real jar: neither `_JAVA_OPTIONS`, which wins over the command line, nor `PLANTUML_*` variables lift its limits. Needs Java and the bundled jar.
 */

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

const { runJar } = await import('./services/plantumlJar.js');
const { REAL_JAR, realJarReady } = await import('./testing/realJar.js');

const SECRET = 'SECRETMARK';
let dir: string;
let included: string;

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
