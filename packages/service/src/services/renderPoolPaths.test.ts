/**
 * One render pool for every local diagram render (rows T27b, T27c): a page-view Mermaid render, a PlantUML jar render, an export and `renderDiagram` calls of a session and of an MCP key all take slots of the same pool; a `renderDiagram` waiting past its limit answers 502 and never starts, a page-view render waiting past it fails as a failed render does; what the host lacks is refused before waiting; a remote PlantUML server takes no slot. mermaid-cli and the jar's process are stand-ins.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { FastifyRequest } from 'fastify';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'render-pool-'));
const JAR = path.join(dir, 'plantuml.jar');
fs.writeFileSync(JAR, 'jar');
afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const config = vi.hoisted(() => {
  const plantuml: { jarPath?: string; servers: string[] } = { servers: [] };
  return {
    roots: {},
    chromePath: process.execPath,
    plantuml,
    diagrams: {
      render: { timeoutMs: 5000, maxSourceBytes: 1000, maxConcurrent: 2 },
    },
    mcp: { maxImageBytes: 1_000_000 },
  };
});
vi.mock('../config/index.js', () => ({ getConfig: () => config }));

/** Each started render's `end`, in start order, with what it was. */
const started = vi.hoisted(() => [] as { what: string; end: () => void }[]);

vi.mock('@mermaid-js/mermaid-cli', () => ({
  run: (_in: string, out: string) =>
    new Promise<void>((resolve) => {
      started.push({
        what: 'mermaid',
        end: () => {
          fs.writeFileSync(out, '<svg/>');
          resolve();
        },
      });
    }),
}));
vi.mock('node:child_process', () => ({
  execFile: (
    _cmd: string,
    args: string[],
    _options: object,
    done: (err: null, stdout: Buffer, stderr: Buffer) => void,
  ) => {
    if (args.includes('--crash')) throw new Error('spawn failed');
    started.push({
      what: 'jar',
      end: () => {
        done(null, Buffer.from('<svg/>'), Buffer.alloc(0));
      },
    });
    return { stdin: { on: () => undefined, end: () => undefined } };
  },
}));

const { configureRenderPool } = await import('./renderPool.js');
const { renderMermaidFromSource, renderMermaidToBuffer } =
  await import('./mermaid.js');
const { renderPlantUmlFromSource } = await import('./plantuml.js');
const { runJar } = await import('./plantumlJar.js');
const { renderDiagramHandlers } =
  await import('../routes/api/renderDiagram.js');

/** A request as the access hook leaves it for a caller of this kind. */
const callerOf = (kind: 'mcpKey' | 'session') =>
  ({ scopes: [], access: { identity: { kind } } }) as unknown as FastifyRequest;

/** `renderDiagram` of Mermaid source as SVG. */
const renderDiagram = (kind: 'mcpKey' | 'session', type = 'mermaid') =>
  renderDiagramHandlers.renderDiagram(
    { body: { type, source: 'graph LR', format: 'svg' } } as never,
    callerOf(kind),
  );

/** Let queued callbacks run. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 10));

beforeEach(() => {
  started.length = 0;
  config.chromePath = process.execPath;
  config.plantuml = { jarPath: JAR, servers: [] };
  config.diagrams.render.timeoutMs = 5000;
  configureRenderPool(2);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('one render pool for every path and caller', () => {
  it('shares its slots between page views, the jar, exports and renderDiagram of any caller', async () => {
    const pageView = renderMermaidFromSource('graph LR');
    await tick();
    const plantUml = renderPlantUmlFromSource(
      '@startuml\n@enduml',
      dir,
      'unrestricted',
    );
    await tick();
    expect(started.map((s) => s.what)).toEqual(['mermaid', 'jar']);

    const session = renderDiagram('session');
    const mcp = renderDiagram('mcpKey');
    const mmdFile = path.join(dir, 'x.mmd');
    fs.writeFileSync(mmdFile, 'graph LR');
    const exported = renderMermaidToBuffer(mmdFile, 'svg');
    await tick();
    expect(started).toHaveLength(2);

    // Slots go first come, first served: the session call, then MCP.
    started[0].end();
    await expect(pageView).resolves.toBe('<svg/>');
    await tick();
    expect(started).toHaveLength(3);
    started[1].end();
    await expect(plantUml).resolves.toBe('<svg/>');
    await tick();
    expect(started).toHaveLength(4);
    started[2].end();
    await expect(session).resolves.toMatchObject({ status: 200 });
    await tick();
    started[3].end();
    await expect(mcp).resolves.toMatchObject({ status: 200 });
    await tick();
    started[4].end();
    await expect(exported).resolves.toEqual(Buffer.from('<svg/>'));
  });

  it('honours the configured size', async () => {
    configureRenderPool(3);
    const renders = [1, 2, 3, 4].map(() => renderDiagram('session'));
    await tick();
    expect(started).toHaveLength(3);
    started.forEach((s) => {
      s.end();
    });
    await tick();
    started[3].end();
    await expect(Promise.all(renders)).resolves.toHaveLength(4);
  });

  it('answers 502 for a renderDiagram past its limit and fails a page view, neither of which starts', async () => {
    configureRenderPool(1);
    config.diagrams.render.timeoutMs = 50;
    const holder = renderMermaidFromSource('graph LR');
    await tick();
    await expect(renderDiagram('session')).rejects.toMatchObject({
      code: 'SERVER_EXPORT_FAILED',
      message: 'Diagram render took longer than 50 ms',
    });
    await expect(renderMermaidFromSource('graph TD')).resolves.toBeNull();
    // A jar run that got no slot fails as one the time limit stopped, and
    // a page-view jar render falls back as a failed jar render does.
    await expect(
      runJar(JAR, ['-pipe'], { cwd: dir, policy: 'unrestricted' }),
    ).rejects.toMatchObject({
      name: 'JarRunError',
      timedOut: true,
      javaMissing: false,
      stdout: Buffer.alloc(0),
    });
    await expect(
      renderPlantUmlFromSource('@startuml\n@enduml', dir, 'unrestricted'),
    ).resolves.toBeNull();
    expect(started).toHaveLength(1);
    started[0].end();
    await expect(holder).resolves.toBe('<svg/>');
  });

  it('refuses what the host lacks before waiting for a slot', async () => {
    configureRenderPool(1);
    const holder = renderMermaidFromSource('graph LR');
    await tick();
    config.plantuml.jarPath = undefined;
    await expect(renderDiagram('mcpKey', 'plantuml')).rejects.toMatchObject({
      code: 'SERVER_NOT_CONFIGURED',
    });
    config.chromePath = path.join(dir, 'no-chrome');
    await expect(renderDiagram('session')).rejects.toMatchObject({
      statusCode: 503,
    });
    expect(started).toHaveLength(1);
    started[0].end();
    await holder;
  });

  it('reports only a missed slot as a timed-out jar run; other errors pass', async () => {
    const caller = new AbortController();
    caller.abort(new Error('caller gave up'));
    await expect(
      runJar(JAR, ['-pipe'], {
        cwd: dir,
        policy: 'unrestricted',
        signal: caller.signal,
      }),
    ).rejects.toMatchObject({ name: 'JarRunError', timedOut: true });
    await expect(
      runJar(JAR, ['--crash'], { cwd: dir, policy: 'unrestricted' }),
    ).rejects.toMatchObject({ name: 'Error', message: 'spawn failed' });
  });

  it('reports a jar run whose caller gave up while it was queued as timed out', async () => {
    configureRenderPool(1);
    const holder = renderMermaidFromSource('graph LR');
    await tick();
    const caller = new AbortController();
    const queued = runJar(JAR, ['-pipe'], {
      cwd: dir,
      policy: 'unrestricted',
      signal: caller.signal,
    });
    await tick();
    caller.abort(new Error('caller gave up'));
    await expect(queued).rejects.toMatchObject({
      name: 'JarRunError',
      timedOut: true,
    });
    expect(started).toHaveLength(1);
    started[0].end();
    await holder;
  });

  it('takes no slot for a render on a remote PlantUML server', async () => {
    configureRenderPool(1);
    const holder = renderMermaidFromSource('graph LR');
    await tick();
    config.plantuml = { jarPath: undefined, servers: ['http://plantuml.test'] };
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('<svg>remote</svg>'));
    try {
      await expect(
        renderPlantUmlFromSource('@startuml\n@enduml', dir, 'unrestricted'),
      ).resolves.toBe('<svg>remote</svg>');
    } finally {
      fetchMock.mockRestore();
    }
    started[0].end();
    await holder;
  });
});
