// @vitest-environment node
/**
 * #287: embedded PlantUML source renders with the jar in the folder of the
 * document it came from (`-pipe`, `cwd`), so relative `!include` resolves
 * there; servers remain the fallback. Every render runs under the
 * caller's render policy; `renderDiagram`'s renders use the jar alone.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The fake jar: called with the command, its arguments and its options
 * (stdin as `input`); returns stdout or throws (an error may carry
 * `stdout`, `stderr` and `code`).
 */
const jar = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', () => ({
  execFile: (
    command: string,
    args: string[],
    options: object,
    done: (err: unknown, stdout: Buffer, stderr: Buffer) => void,
  ) => ({
    stdin: {
      on: () => undefined,
      end: (input?: string) => {
        try {
          const stdout = jar(command, args, { ...options, input }) as Buffer;
          done(null, stdout, Buffer.alloc(0));
        } catch (err) {
          const { stdout, stderr } = err as {
            stdout?: Buffer;
            stderr?: Buffer;
          };
          done(err, stdout ?? Buffer.alloc(0), stderr ?? Buffer.alloc(0));
        }
      },
    },
  }),
}));

const plantuml = vi.hoisted(() => {
  const config: { jarPath?: string; javaPath?: string; servers: string[] } = {
    javaPath: '/jdk/java',
    servers: ['https://puml.test/plantuml'],
  };
  return config;
});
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

describe('renderPlantUmlFromSource (#287)', () => {
  it("pipes the source to the jar with the document's folder as working directory", async () => {
    jar.mockReturnValue(Buffer.from('<svg>ok</svg>'));
    expect(await renderPlantUmlFromSource(SOURCE, docDir, 'unrestricted')).toBe(
      '<svg>ok</svg>',
    );
    const [java, args, options] = jar.mock.calls[0] as [
      string,
      string[],
      { input: string; cwd: string },
    ];
    expect(java).toBe('/jdk/java');
    expect(args).toEqual([
      '-DPLANTUML_SECURITY_PROFILE=UNSECURE',
      '-jar',
      '/tools/plantuml.jar',
      '-pipe',
      '-tsvg',
    ]);
    expect(options).toMatchObject({ input: SOURCE, cwd: docDir });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('runs in the OS temp dir without a folder, or when it is gone', async () => {
    jar.mockReturnValue(Buffer.from('<svg/>'));
    await renderPlantUmlFromSource(SOURCE, undefined, 'unrestricted');
    await renderPlantUmlFromSource(
      SOURCE,
      path.join(docDir, 'gone'),
      'unrestricted',
    );
    for (const call of jar.mock.calls)
      expect((call[2] as { cwd: string }).cwd).toBe(os.tmpdir());
  });

  it('keeps the output of a render that ends with errors, as for files', async () => {
    jar.mockImplementation(() => {
      throw Object.assign(new Error('exit 200'), {
        stdout: Buffer.from('<svg>error image</svg>'),
        stderr: Buffer.from('Error line 2'),
      });
    });
    expect(await renderPlantUmlFromSource(SOURCE, docDir, 'unrestricted')).toBe(
      '<svg>error image</svg>',
    );
    expect(console.warn).toHaveBeenCalledWith(
      '[PlantUML jar] stderr:',
      'Error line 2',
    );
  });

  it('falls back to the servers when the jar fails, or is not configured', async () => {
    jar.mockImplementation(() => {
      throw new Error('no java');
    });
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response('<svg>server</svg>')),
    );
    expect(await renderPlantUmlFromSource(SOURCE, docDir, 'unrestricted')).toBe(
      '<svg>server</svg>',
    );
    expect(String(fetchMock.mock.calls[0][0])).toMatch(
      /^https:\/\/puml\.test\/plantuml\/svg\//,
    );

    plantuml.jarPath = undefined;
    jar.mockClear();
    expect(await renderPlantUmlFromSource(SOURCE, docDir, 'unrestricted')).toBe(
      '<svg>server</svg>',
    );
    expect(jar).not.toHaveBeenCalled();
  });

  it('answers null when every renderer fails, or the jar writes nothing', async () => {
    jar.mockReturnValue(Buffer.alloc(0));
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response('nope', { status: 500 })),
    );
    expect(
      await renderPlantUmlFromSource(SOURCE, docDir, 'unrestricted'),
    ).toBeNull();
    fetchMock.mockRejectedValue(new Error('offline'));
    expect(
      await renderPlantUmlFromSource(SOURCE, docDir, 'unrestricted'),
    ).toBeNull();
  });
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

describe('renderPlantUml (files)', () => {
  it("still renders a file in its own folder, falling back to the servers with the file's source", async () => {
    const file = path.join(docDir, 'd.puml');
    fs.writeFileSync(file, SOURCE);
    jar.mockImplementation(() => {
      throw new Error('no java');
    });
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response('<svg>server</svg>')),
    );
    const result = await renderPlantUml(file, 'svg', 'unrestricted');
    expect((jar.mock.calls[0][2] as { cwd: string }).cwd).toBe(docDir);
    expect(result?.method).toBe('https://puml.test/plantuml');
    expect(result?.buffer.toString()).toBe('<svg>server</svg>');
  });

  it.each([
    ['exits 0', false, 0],
    ['exits non-zero with output', true, 1],
  ])(
    'serves the output of a jar that %s, run with the default java',
    async (_how, fails, warnings) => {
      const file = path.join(docDir, 'd.puml');
      fs.writeFileSync(file, SOURCE);
      plantuml.javaPath = undefined;
      jar.mockImplementation((_java: string, args: string[]) => {
        const outDir = args[args.indexOf('-o') + 1];
        fs.writeFileSync(path.join(outDir, 'd.svg'), '<svg>jar</svg>');
        if (fails) throw new Error('exit 1');
        return Buffer.alloc(0);
      });
      const result = await renderPlantUml(file, 'svg', 'unrestricted');
      expect(result).toMatchObject({ method: 'jar' });
      expect(result?.buffer.toString()).toBe('<svg>jar</svg>');
      expect(jar.mock.calls[0][0]).toBe('java');
      // A render with warnings is logged as one.
      expect(console.warn).toHaveBeenCalledTimes(warnings);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['exits 0', false],
    ['exits non-zero', true],
  ])(
    'treats an empty file from a jar that %s as a failed render (#328)',
    async (_how, fails) => {
      const file = path.join(docDir, 'd.puml');
      fs.writeFileSync(file, SOURCE);
      // As the stock jar does for -tpdf: an empty output file.
      jar.mockImplementation((_java: string, args: string[]) => {
        const outDir = args[args.indexOf('-o') + 1];
        fs.writeFileSync(path.join(outDir, 'd.pdf'), '');
        if (fails) throw new Error('exit 1');
        return Buffer.alloc(0);
      });
      fetchMock.mockImplementation(() =>
        Promise.resolve(new Response('%PDF-server')),
      );
      const result = await renderPlantUml(file, 'pdf', 'unrestricted');
      expect(result?.method).toBe('https://puml.test/plantuml');
      expect(result?.buffer.toString()).toBe('%PDF-server');
    },
  );

  it('passes a file name with shell syntax as one argument, never to a shell', async () => {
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
  });
});
