// @vitest-environment node
/**
 * `GET /api/diagram/:type/:hash`: a registered source renders under the
 * engine its hash was made for, and is not found under another; the SVG is
 * sanitized and sandboxed (Decisions 51, 54).
 */

import type { FastifyRequest } from 'fastify';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { diagramKey } from '../../services/diagramCache.js';

const sources = vi.hoisted(() => new Map<string, { source: string }>());
const renderDiagramToSvg = vi.hoisted(() => vi.fn());
vi.mock('../../services/diagramRegistry.js', () => ({
  recallDiagramSource: (hash: string) => sources.get(hash) ?? null,
}));
vi.mock('../../services/embeddedDiagrams.js', () => ({ renderDiagramToSvg }));

const { diagramsHandlers } = await import('./diagrams.js');

const SOURCE = 'graph LR\n  A --> B';
const HASH = diagramKey('mermaid', SOURCE);

const get = (type: 'mermaid' | 'plantuml', hash: string) =>
  diagramsHandlers.diagram(
    { params: { type, hash } } as never,
    {} as FastifyRequest,
  );

beforeEach(() => {
  sources.clear();
  sources.set(HASH, { source: SOURCE });
  renderDiagramToSvg.mockReset().mockResolvedValue('<svg/>');
});

describe('diagram', () => {
  it('renders a source under the engine its hash was made for', async () => {
    await expect(get('mermaid', `${HASH}.svg`)).resolves.toMatchObject({
      body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    });
    expect(renderDiagramToSvg).toHaveBeenCalledWith('mermaid', {
      source: SOURCE,
    });
  });

  it('sends the SVG sanitized and sandboxed', async () => {
    renderDiagramToSvg.mockResolvedValue(
      '<svg onload="alert(1)"><script>alert(2)</script><text>t</text></svg>',
    );
    await expect(get('mermaid', HASH)).resolves.toMatchObject({
      body: '<svg xmlns="http://www.w3.org/2000/svg"><text>t</text></svg>',
      headers: {
        'content-type': 'image/svg+xml',
        'x-content-type-options': 'nosniff',
        'content-security-policy': 'sandbox',
      },
    });
  });

  it('does not find a hash asked for under another engine', async () => {
    await expect(get('plantuml', HASH)).rejects.toMatchObject({
      code: 'SERVER_NOT_FOUND',
    });
    expect(renderDiagramToSvg).not.toHaveBeenCalled();
  });

  it('refuses a malformed hash and does not find an unknown one', async () => {
    await expect(get('mermaid', 'x')).rejects.toMatchObject({
      code: 'SERVER_INVALID_REQUEST',
    });
    await expect(get('mermaid', 'b'.repeat(64))).rejects.toMatchObject({
      code: 'SERVER_NOT_FOUND',
    });
  });
});
