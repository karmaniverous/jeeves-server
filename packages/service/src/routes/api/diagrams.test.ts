// @vitest-environment node
/**
 * `GET /api/diagram/:type/:hash`: a registered source renders under the
 * engine its hash was made for, and is not found under another; the SVG is
 * sanitized and sandboxed (Decisions 51, 54).
 */

import type { FastifyRequest } from 'fastify';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { diagramKey } from '../../services/diagramCache.js';

const sources = vi.hoisted(
  () => new Map<string, { source: string; policy?: string }>(),
);
const renderDiagramToSvg = vi.hoisted(() => vi.fn());
vi.mock('../../services/diagramRegistry.js', () => ({
  recallDiagramSource: (hash: string) => sources.get(hash) ?? null,
}));
vi.mock('../../services/embeddedDiagrams.js', () => ({ renderDiagramToSvg }));

const { diagramsHandlers } = await import('./diagrams.js');

const SOURCE = 'graph LR\n  A --> B';
const HASH = diagramKey('mermaid', SOURCE, undefined, 'unrestricted');

const get = (
  type: 'mermaid' | 'plantuml',
  hash: string,
  request: Partial<FastifyRequest> = {},
) =>
  diagramsHandlers.diagram(
    { params: { type, hash } } as never,
    request as FastifyRequest,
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
    // A caller with no credential (a share-link viewer), as before 3.17.
    expect(renderDiagramToSvg).toHaveBeenCalledWith(
      'mermaid',
      { source: SOURCE },
      'unrestricted',
    );
  });

  it('renders a source an MCP key registered restricted for anyone, and only under the hash of that policy', async () => {
    const PUML = '@startuml\n!include x.iuml\n@enduml';
    const restricted = diagramKey('plantuml', PUML, undefined, 'restricted');
    sources.set(restricted, { source: PUML, policy: 'restricted' });
    await get('plantuml', restricted);
    expect(renderDiagramToSvg).toHaveBeenCalledWith(
      'plantuml',
      { source: PUML, policy: 'restricted' },
      'unrestricted',
    );
    // The same entry under the unrestricted hash: not found.
    const open = diagramKey('plantuml', PUML, undefined, 'unrestricted');
    sources.set(open, { source: PUML, policy: 'restricted' });
    await expect(get('plantuml', open)).rejects.toMatchObject({
      code: 'SERVER_NOT_FOUND',
    });
  });

  it("renders under an MCP key's restricted policy, and keeps PlantUML out of shared caches", async () => {
    const PUML = '@startuml\nA -> B\n@enduml';
    const hash = diagramKey('plantuml', PUML, undefined, 'unrestricted');
    sources.set(hash, { source: PUML });
    const res = await get('plantuml', hash, {
      access: {
        entry: 'diagram',
        class: 'public',
        identity: { kind: 'mcpKey', name: 'n', seed: 's', scopes: [] },
      },
    });
    expect(renderDiagramToSvg).toHaveBeenCalledWith(
      'plantuml',
      { source: PUML },
      'restricted',
    );
    expect(res.headers).toMatchObject({
      'cache-control': 'private, max-age=86400, immutable',
      vary: 'Authorization',
    });
    // Mermaid renders the same for everyone: still cached publicly.
    const mermaid = await get('mermaid', HASH);
    expect(mermaid.headers?.['cache-control']).toBe(
      'public, max-age=86400, immutable',
    );
    expect(mermaid.headers).not.toHaveProperty('vary');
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
