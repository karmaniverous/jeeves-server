import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The fake jar (`testing/fakeJar.ts`): returns stdout or throws. */
const jar = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async () =>
  (await import('../testing/fakeJar.js')).fakeChildProcess(jar),
);

const plantuml = vi.hoisted(() => {
  const config: { jarPath?: string; javaPath?: string; servers: string[] } = {
    javaPath: '/jdk/java',
    servers: ['https://puml.test/plantuml'],
  };
  return config;
});
vi.mock('../config/index.js', () => ({
  getConfig: () => ({
    plantuml,
    diagrams: { render: { timeoutMs: 30_000, maxConcurrent: 4 } },
  }),
}));

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

const { renderPlantUml } = await import('./plantuml.js');

const SOURCE = '@startuml\n!include styles.iuml\nA -> B\n@enduml';
let docDir: string;

beforeEach(() => {
  vi.clearAllMocks();
  plantuml.jarPath = '/tools/plantuml.jar';
  plantuml.javaPath = '/jdk/java';
  docDir = fs.mkdtempSync(path.join(os.tmpdir(), 'puml-doc-'));
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(docDir, { recursive: true, force: true });
});

describe('renderPlantUml (files)', () => {
  it(
    'passes a file name with shell syntax as one argument, never to a shell',
    {
      meta: {
        harm: 'access',
        catches:
          "A file's name runs a command on the host when the diagram is drawn.",
      },
    },
    async () => {
      // (No `"` in the name: Windows refuses it.)
      const file = path.join(docDir, 'x$(touch pwned) `id`.puml');
      fs.writeFileSync(file, SOURCE);
      jar.mockReturnValue(Buffer.alloc(0));
      fetchMock.mockRejectedValue(new Error('offline'));
      await renderPlantUml(file, 'svg', 'unrestricted');
      const [java, args] = jar.mock.calls[0] as [string, string[]];
      expect(java).toBe('/jdk/java');
      expect(args.at(-1)).toBe(file);
      expect(args.slice(0, 4)).toEqual([
        '-DPLANTUML_SECURITY_PROFILE=UNSECURE',
        '-jar',
        plantuml.jarPath,
        '-tsvg',
      ]);
    },
  );
});
