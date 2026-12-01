// @vitest-environment node
/**
 * PlantUML renders under a render policy (restricted: INTERNET with both
 * file lists emptied, servers still the fallback), and `renderDiagram`'s
 * jar-only render: time limit, error image, and the failures it reports.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The fake jar (`testing/fakeJar.ts`): returns stdout or throws. */
const jar = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async () =>
  (await import('../testing/fakeJar.js')).fakeChildProcess(jar),
);

const plantuml = vi.hoisted(() => ({
  jarPath: '/tools/plantuml.jar',
  javaPath: '/jdk/java',
  servers: ['https://puml.test/plantuml'],
}));
vi.mock('../config/index.js', () => ({ getConfig: () => ({ plantuml }) }));

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

const { renderPlantUml, renderPlantUmlFromSource, renderPlantUmlLocally } =
  await import('./plantuml.js');
const { JarRunError } = await import('./plantumlJar.js');

const SOURCE = '@startuml\n!include styles.iuml\nA -> B\n@enduml';
let docDir: string;

beforeEach(() => {
  vi.clearAllMocks();
  docDir = fs.mkdtempSync(path.join(os.tmpdir(), 'puml-render-'));
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  return () => {
    vi.restoreAllMocks();
    fs.rmSync(docDir, { recursive: true, force: true });
  };
});

describe('render policy', () => {
  it('runs a restricted render with INTERNET and both file lists emptied', async () => {
    jar.mockReturnValue(Buffer.from('<svg/>'));
    await renderPlantUmlFromSource(SOURCE, docDir, 'restricted');
    const file = path.join(docDir, 'd.puml');
    fs.writeFileSync(file, SOURCE);
    await renderPlantUml(file, 'svg', 'restricted');
    for (const call of jar.mock.calls) {
      const args = call[1] as string[];
      expect(args.slice(0, 3)).toEqual([
        '-DPLANTUML_SECURITY_PROFILE=INTERNET',
        `-Dplantuml.include.path=${path.delimiter}`,
        `-Dplantuml.allowlist.path=${path.delimiter}`,
      ]);
      expect(args[3]).toBe('-jar');
    }
  });

  it('still falls back to the servers for a restricted render', async () => {
    jar.mockImplementation(() => {
      throw new Error('no java');
    });
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response('<svg>server</svg>')),
    );
    expect(await renderPlantUmlFromSource(SOURCE, docDir, 'restricted')).toBe(
      '<svg>server</svg>',
    );
  });
});

describe('renderPlantUmlLocally (renderDiagram)', () => {
  const run = (format = 'png') =>
    renderPlantUmlLocally('/tools/plantuml.jar', SOURCE, format, {
      policy: 'restricted',
      timeoutMs: 1234,
    });

  it('pipes the source to the jar in the temp dir, with the time limit, never a server', async () => {
    jar.mockReturnValue(Buffer.from('PNG'));
    expect((await run())?.toString()).toBe('PNG');
    const [, args, options] = jar.mock.calls[0] as [
      string,
      string[],
      { cwd: string; timeout: number; input: string },
    ];
    expect(args.slice(-2)).toEqual(['-pipe', '-tpng']);
    expect(args[0]).toBe('-DPLANTUML_SECURITY_PROFILE=INTERNET');
    expect(options).toMatchObject({
      cwd: os.tmpdir(),
      timeout: 1234,
      input: SOURCE,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps an error image, and answers null when the jar writes nothing', async () => {
    jar.mockImplementation(() => {
      throw Object.assign(new Error('exit 200'), {
        stdout: Buffer.from('<svg>error</svg>'),
      });
    });
    expect((await run('svg'))?.toString()).toBe('<svg>error</svg>');
    jar.mockReturnValue(Buffer.alloc(0));
    expect(await run()).toBeNull();
  });

  it.each([
    [
      'Java is missing',
      { code: 'ENOENT' },
      { javaMissing: true, timedOut: false },
    ],
    [
      'the time limit ends it',
      { killed: true, signal: 'SIGTERM' },
      { javaMissing: false, timedOut: true },
    ],
    ['it crashes', { code: 1 }, { javaMissing: false, timedOut: false }],
  ])('throws a JarRunError when %s', async (_when, fields, expected) => {
    jar.mockImplementation(() => {
      throw Object.assign(new Error('failed'), fields);
    });
    const err: unknown = await run().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(JarRunError);
    expect(err).toMatchObject(expected);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
