/**
 * `renderDiagram`'s handler with the renderers mocked: Mermaid's render, failure and time limit, and how PlantUML jar failures map to route errors (no jar configured, Java missing, a crash). The real-jar paths are in `src/renderDiagram.test.ts`.
 */

import type { FastifyRequest } from 'fastify';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const config = vi.hoisted(() => {
  const plantuml: { jarPath?: string } = { jarPath: '/tools/plantuml.jar' };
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
  config.plantuml.jarPath = '/tools/plantuml.jar';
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
    expect(renderPlantUmlLocally).toHaveBeenCalledWith(
      '/tools/plantuml.jar',
      'x',
      'png',
      { policy: 'restricted', timeoutMs: 50 },
    );
  });

  it('answers 501 without a jar or without Java, 502 for a crash or no output', async () => {
    config.plantuml.jarPath = undefined;
    expect(await call({ type: 'plantuml', source: 'x' })).toMatchObject({
      statusCode: 501,
      code: 'SERVER_NOT_CONFIGURED',
    });
    expect(renderPlantUmlLocally).not.toHaveBeenCalled();
    config.plantuml.jarPath = '/tools/plantuml.jar';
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
