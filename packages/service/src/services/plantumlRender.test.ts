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
vi.mock('../config/index.js', () => ({
  getConfig: () => ({
    plantuml,
    diagrams: { render: { timeoutMs: 30_000, maxConcurrent: 4 } },
  }),
}));

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

const {
  PlantUmlRefused,
  renderPlantUml,
  renderPlantUmlFromSource,
  renderPlantUmlLocally,
} = await import('./plantuml.js');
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
        `-Dplantuml.include.path=${path.delimiter}${path.delimiter}`,
        `-Dplantuml.allowlist.path=${path.delimiter}${path.delimiter}`,
      ]);
      expect(args[3]).toBe('-jar');
    }
  });

  it('runs a restricted render without the variables that could widen it, an unrestricted one with all', async () => {
    jar.mockReturnValue(Buffer.from('<svg/>'));
    const widening = {
      _JAVA_OPTIONS: '-DPLANTUML_SECURITY_PROFILE=UNSECURE',
      JAVA_TOOL_OPTIONS: '-Dx=1',
      JDK_JAVA_OPTIONS: '-Dx=2',
      PLANTUML_ALLOWLIST_PATH: '/',
      'plantuml.include.path': '/',
      // Every other PlantUML setting goes too (#351 owner decision 3).
      PLANTUML_ALLOW_JAVASCRIPT_IN_LINK: 'true',
      plantuml_some_future_setting: 'x',
      'plantuml.limit.size': '1',
    };
    const saved = { ...process.env };
    Object.assign(process.env, widening, {
      KEEP_ME: 'yes',
      PLANTUML_LIMIT_SIZE: '8192',
      PLANTUML_SECURITY_PROFILE: 'UNSECURE',
    });
    const envOf = (call: number) =>
      (
        jar.mock.calls[call] as [string, string[], { env: NodeJS.ProcessEnv }]
      )[2].env;
    // Checked before the environment is restored: the unrestricted run
    // shares it.
    try {
      await renderPlantUmlFromSource(SOURCE, docDir, 'restricted');
      await renderPlantUmlFromSource(SOURCE, docDir, 'unrestricted');
      for (const name of Object.keys(widening))
        expect(envOf(0)).not.toHaveProperty([name]);
      expect(envOf(0)).toHaveProperty('KEEP_ME', 'yes');
      // PLANTUML_LIMIT_SIZE alone stays (it only bounds the output).
      expect(envOf(0)).toHaveProperty('PLANTUML_LIMIT_SIZE', '8192');
      expect(envOf(0)).not.toHaveProperty('PLANTUML_SECURITY_PROFILE');
      expect(envOf(1)).toMatchObject({ ...widening, KEEP_ME: 'yes' });
    } finally {
      for (const name of [
        ...Object.keys(widening),
        'KEEP_ME',
        'PLANTUML_LIMIT_SIZE',
        'PLANTUML_SECURITY_PROFILE',
      ])
        // Put back what was there before, remove what wasn't.
        if (name in saved) process.env[name] = saved[name];
        else Reflect.deleteProperty(process.env, name);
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

  it("refuses PlantUML's error image with its message (#351 finding 25), and answers null when the jar writes nothing", async () => {
    jar.mockImplementation(() => {
      throw Object.assign(new Error('exit 200'), {
        stdout: Buffer.from('<svg>error</svg>'),
        stderr: Buffer.from(
          'Picked up JAVA_TOOL_OPTIONS: -Dx=1\nERROR\n1\ncannot include /etc/x\nError line 2 in standard input\n',
        ),
      });
    });
    const err: unknown = await run('svg').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PlantUmlRefused);
    expect((err as Error).message).toBe('cannot include /etc/x (line 2)');
    // A page view keeps showing the error image, as before.
    expect(await renderPlantUmlFromSource(SOURCE, docDir, 'restricted')).toBe(
      '<svg>error</svg>',
    );
    jar.mockReturnValue(Buffer.alloc(0));
    expect(await run()).toBeNull();
  });

  it('throws a JarRunError for a failed run with output but no refusal (a killed JVM)', async () => {
    jar.mockImplementation(() => {
      throw Object.assign(new Error('killed'), {
        stdout: Buffer.from('<svg>part'),
        stderr: Buffer.from('Exception in thread main'),
      });
    });
    const err: unknown = await run('svg').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(JarRunError);
  });

  it.each([
    [
      'Java is missing',
      { code: 'ENOENT' },
      { javaMissing: true, timedOut: false },
    ],
    [
      'the time limit ends it, even with partial output',
      { killed: true, signal: 'SIGTERM', stdout: Buffer.from('<svg>part') },
      { javaMissing: false, timedOut: true, tooLarge: false },
    ],
    [
      'its output passes the output limit',
      {
        killed: true,
        code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER',
        stdout: Buffer.from('<svg>part'),
      },
      { javaMissing: false, timedOut: false, tooLarge: true },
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
