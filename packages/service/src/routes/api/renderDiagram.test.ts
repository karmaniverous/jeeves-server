/**
 * `renderDiagram`'s handler with the renderers mocked: Mermaid's render, failure and time limit, and how PlantUML jar failures map to route errors (no jar configured, Java missing, a crash). The real-jar paths are in `src/renderDiagram.test.ts`.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { FastifyRequest } from 'fastify';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** A folder holding a stand-in jar file and diagram files. */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'render-diagram-'));
const JAR = path.join(dir, 'plantuml.jar');
fs.writeFileSync(JAR, 'jar');
afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const files = vi.hoisted(() => ({ fsPath: '' }));
vi.mock('../../util/platform.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getRoots: () => [],
  urlPathToFs: () => files.fsPath,
}));
vi.mock('./scopeGuard.js', () => ({ requireInScope: vi.fn() }));

const config = vi.hoisted(() => {
  const plantuml: { jarPath?: string } = {};
  return {
    roots: {},
    plantuml,
    diagrams: { render: { timeoutMs: 50, maxSourceBytes: 1000 } },
    mcp: { maxImageBytes: 1000 },
  };
});
vi.mock('../../config/index.js', () => ({ getConfig: () => config }));
const renderMermaidSourceToBuffer = vi.hoisted(() => vi.fn());
vi.mock('../../services/mermaid.js', () => ({ renderMermaidSourceToBuffer }));
const renderPlantUmlLocally = vi.hoisted(() => vi.fn());
vi.mock('../../services/plantuml.js', () => ({ renderPlantUmlLocally }));
vi.mock('../../services/puppeteer.js', () => ({ requireChrome: vi.fn() }));

const { renderDiagramHandlers } = await import('./renderDiagram.js');
const { JarRunError } = await import('../../services/plantumlJar.js');

/** Call the handler; the reply, or the error's code and status. */
async function call(body: object) {
  try {
    return await renderDiagramHandlers.renderDiagram(
      { body } as never,
      { scopes: [] } as unknown as FastifyRequest,
    );
  } catch (err) {
    const { code, statusCode, message } = err as {
      code: string;
      statusCode: number;
      message: string;
    };
    return { code, statusCode, message };
  }
}

const jarError = (javaMissing: boolean, timedOut: boolean) =>
  new JarRunError('failed', Buffer.alloc(0), '', javaMissing, timedOut);

beforeEach(() => {
  vi.clearAllMocks();
  config.plantuml.jarPath = JAR;
});

describe('renderDiagram: Mermaid', () => {
  it('renders source in the asked format', async () => {
    renderMermaidSourceToBuffer.mockResolvedValue(Buffer.from('<svg/>'));
    expect(
      await call({ type: 'mermaid', source: 'graph LR', format: 'svg' }),
    ).toMatchObject({
      headers: {
        'content-type': 'image/svg+xml',
        'content-security-policy': 'sandbox',
      },
    });
    expect(renderMermaidSourceToBuffer).toHaveBeenCalledWith('graph LR', 'svg');
  });

  it('answers 502 for a failed render, and for one past the time limit', async () => {
    renderMermaidSourceToBuffer.mockResolvedValue(null);
    expect(await call({ type: 'mermaid', source: 'x' })).toMatchObject({
      code: 'SERVER_EXPORT_FAILED',
      message: 'Mermaid render failed',
    });
    renderMermaidSourceToBuffer.mockReturnValue(new Promise(() => undefined));
    expect(await call({ type: 'mermaid', source: 'x' })).toMatchObject({
      code: 'SERVER_EXPORT_FAILED',
      message: 'Diagram render took longer than 50 ms',
    });
  });
});

describe('renderDiagram: PlantUML jar failures', () => {
  it('renders restricted, within the time limit', async () => {
    renderPlantUmlLocally.mockResolvedValue(Buffer.from('PNG'));
    await call({ type: 'plantuml', source: 'x' });
    expect(renderPlantUmlLocally).toHaveBeenCalledWith(JAR, 'x', 'png', {
      policy: 'restricted',
      timeoutMs: 50,
    });
  });

  it('answers 501 without a jar or without Java, 502 for a crash or no output', async () => {
    config.plantuml.jarPath = undefined;
    expect(await call({ type: 'plantuml', source: 'x' })).toMatchObject({
      statusCode: 501,
      code: 'SERVER_NOT_CONFIGURED',
    });
    expect(renderPlantUmlLocally).not.toHaveBeenCalled();
    // A configured jar that isn't there: as without one, Java never runs.
    config.plantuml.jarPath = path.join(dir, 'missing.jar');
    expect(await call({ type: 'plantuml', source: 'x' })).toMatchObject({
      statusCode: 501,
    });
    expect(renderPlantUmlLocally).not.toHaveBeenCalled();
    config.plantuml.jarPath = JAR;
    renderPlantUmlLocally.mockRejectedValue(jarError(true, false));
    expect(await call({ type: 'plantuml', source: 'x' })).toMatchObject({
      statusCode: 501,
    });
    renderPlantUmlLocally.mockRejectedValue(jarError(false, false));
    expect(await call({ type: 'plantuml', source: 'x' })).toMatchObject({
      code: 'SERVER_EXPORT_FAILED',
      message: 'Plantuml render failed',
    });
    renderPlantUmlLocally.mockResolvedValue(null);
    expect(await call({ type: 'plantuml', source: 'x' })).toMatchObject({
      code: 'SERVER_EXPORT_FAILED',
    });
  });

  it('answers 413 for output over the jar output limit', async () => {
    renderPlantUmlLocally.mockRejectedValue(
      new JarRunError('big', Buffer.from('x'), '', false, false, true),
    );
    expect(await call({ type: 'plantuml', source: 'x' })).toMatchObject({
      statusCode: 413,
      code: 'SERVER_TOO_LARGE',
    });
  });

  it('refuses a file over the source limit from its size, without reading it', async () => {
    files.fsPath = path.join(dir, 'big.puml');
    fs.writeFileSync(files.fsPath, 'x'.repeat(1001));
    const read = vi.spyOn(fs, 'readFileSync');
    try {
      expect(
        await call({ type: 'plantuml', path: '/j/big.puml' }),
      ).toMatchObject({ statusCode: 413, code: 'SERVER_TOO_LARGE' });
      expect(read).not.toHaveBeenCalledWith(files.fsPath, 'utf8');
    } finally {
      read.mockRestore();
    }
  });

  it('counts source size in UTF-8 bytes', async () => {
    renderPlantUmlLocally.mockResolvedValue(Buffer.from('PNG'));
    // 334 three-byte characters: 1002 bytes, over the 1000-byte limit.
    expect(
      await call({ type: 'plantuml', source: '€'.repeat(334) }),
    ).toMatchObject({ statusCode: 413, code: 'SERVER_TOO_LARGE' });
    expect(
      await call({ type: 'plantuml', source: '€'.repeat(333) }),
    ).toMatchObject({ status: 200 });
  });
});

describe('renderDiagram: concurrent renders of MCP calls (T11a)', () => {
  /** The handler with fresh render slots. */
  const freshHandler = async () => {
    vi.resetModules();
    const mod = await import('./renderDiagram.js');
    return {
      handler: mod.renderDiagramHandlers.renderDiagram,
      max: mod.RENDER_CONCURRENCY,
    };
  };

  /** Renders the test ends by hand: each call's `finish` settles it. */
  const heldRenders = () => {
    const finish: (() => void)[] = [];
    renderMermaidSourceToBuffer.mockImplementation(
      () =>
        new Promise<Buffer>((resolve) => {
          finish.push(() => {
            resolve(Buffer.from('<svg/>'));
          });
        }),
    );
    return finish;
  };

  /** A request as the access hook leaves it for a caller of this kind. */
  const callerOf = (kind: 'mcpKey' | 'session') =>
    ({
      scopes: [],
      access: { identity: { kind } },
    }) as unknown as FastifyRequest;
  const request = callerOf('mcpKey');
  const body = { type: 'mermaid', source: 'graph LR', format: 'svg' } as never;

  it('leaves calls with any other credential uncapped', async () => {
    const { handler } = await freshHandler();
    config.diagrams.render.timeoutMs = 5000;
    try {
      const finish = heldRenders();
      const session = callerOf('session');
      const replies = [1, 2, 3].map(() => handler({ body } as never, session));
      await new Promise((resolve) => setImmediate(resolve));
      expect(renderMermaidSourceToBuffer).toHaveBeenCalledTimes(3);
      finish.forEach((done) => {
        done();
      });
      await expect(Promise.all(replies)).resolves.toHaveLength(3);
    } finally {
      config.diagrams.render.timeoutMs = 50;
    }
  });

  it('runs two MCP renders at once; a third starts when one ends', async () => {
    const { handler, max } = await freshHandler();
    expect(max).toBe(2);
    config.diagrams.render.timeoutMs = 5000;
    try {
      const finish = heldRenders();
      const replies = [1, 2, 3].map(() => handler({ body } as never, request));
      await new Promise((resolve) => setImmediate(resolve));
      expect(renderMermaidSourceToBuffer).toHaveBeenCalledTimes(2);
      finish[0]();
      await expect(replies[0]).resolves.toMatchObject({ status: 200 });
      expect(renderMermaidSourceToBuffer).toHaveBeenCalledTimes(3);
      finish[1]();
      finish[2]();
      await expect(Promise.all(replies)).resolves.toHaveLength(3);
    } finally {
      config.diagrams.render.timeoutMs = 50;
    }
  });

  it('answers 502 for a call that waited past the time limit, and never runs it', async () => {
    const { handler } = await freshHandler();
    const finish = heldRenders();
    // Two renders past their limit: 502, but they still hold their slots.
    for (const reply of [1, 2].map(() => handler({ body } as never, request)))
      await expect(reply).rejects.toMatchObject({
        code: 'SERVER_EXPORT_FAILED',
      });
    await expect(handler({ body } as never, request)).rejects.toMatchObject({
      code: 'SERVER_EXPORT_FAILED',
      message: 'Diagram render took longer than 50 ms',
    });
    expect(renderMermaidSourceToBuffer).toHaveBeenCalledTimes(2);
    // When the abandoned renders end, the slots are free again.
    finish.forEach((done) => {
      done();
    });
    await new Promise((resolve) => setImmediate(resolve));
    renderMermaidSourceToBuffer.mockResolvedValue(Buffer.from('<svg/>'));
    await expect(handler({ body } as never, request)).resolves.toMatchObject({
      status: 200,
    });
    // The call that gave up never ran: two abandoned renders and this one.
    expect(renderMermaidSourceToBuffer).toHaveBeenCalledTimes(3);
  });

  it('refuses a render the host lacks at once, without waiting for a slot', async () => {
    const { handler } = await freshHandler();
    heldRenders();
    config.diagrams.render.timeoutMs = 5000;
    config.plantuml.jarPath = undefined;
    try {
      const held = [1, 2].map(() => handler({ body } as never, request));
      const started = Date.now();
      await expect(
        handler({ body: { type: 'plantuml', source: 'x' } } as never, request),
      ).rejects.toMatchObject({ code: 'SERVER_NOT_CONFIGURED' });
      expect(Date.now() - started).toBeLessThan(1000);
      void Promise.allSettled(held);
    } finally {
      config.diagrams.render.timeoutMs = 50;
    }
  });
});
