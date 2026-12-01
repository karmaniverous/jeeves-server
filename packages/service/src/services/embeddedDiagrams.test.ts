// @vitest-environment node
/**
 * #287: embedded PlantUML is registered, cached and rendered with the folder
 * of the document it is embedded in, so relative `!include` resolves there
 * and the same source in two folders never shares a render.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const renderPlantUmlFromSource = vi.hoisted(() => vi.fn());
const renderMermaidFromSource = vi.hoisted(() => vi.fn());
vi.mock('./plantuml.js', () => ({ renderPlantUmlFromSource }));
vi.mock('./mermaid.js', () => ({ renderMermaidFromSource }));

const { diagramKey, initDiagramCache } = await import('./diagramCache.js');
const { recallDiagramSource } = await import('./diagramRegistry.js');
const { registerDiagram, renderDiagramToSvg, renderEmbeddedDiagrams } =
  await import('./embeddedDiagrams.js');

const INCLUDING = '@startuml\n!include styles.iuml\nA -> B\n@enduml\n';
let cacheDir: string;
let docA: string;
let docB: string;

/** The hash a placeholder carries. */
const hashOf = (placeholder: string) =>
  /data-diagram-hash="([a-f0-9]{64})"/.exec(placeholder)?.[1] ?? '';

beforeEach(() => {
  vi.clearAllMocks();
  cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'embedded-cache-'));
  docA = fs.mkdtempSync(path.join(os.tmpdir(), 'embedded-a-'));
  docB = fs.mkdtempSync(path.join(os.tmpdir(), 'embedded-b-'));
  initDiagramCache(cacheDir);
  renderPlantUmlFromSource.mockImplementation((_s: string, dir?: string) =>
    Promise.resolve(`<svg>${dir ?? 'tmp'}</svg>`),
  );
});

afterEach(() => {
  for (const dir of [cacheDir, docA, docB])
    fs.rmSync(dir, { recursive: true, force: true });
});

describe('embedded PlantUML includes (#287)', () => {
  it("registers an including diagram with its document's folder", () => {
    const placeholder = registerDiagram(
      'plantuml',
      INCLUDING,
      docA,
      'unrestricted',
    );
    const hash = hashOf(placeholder);
    expect(hash).toBe(diagramKey('plantuml', INCLUDING, docA, 'unrestricted'));
    expect(placeholder).toContain(`<!--DIAGRAM:plantuml:${hash}-->`);
    expect(recallDiagramSource(hash)).toEqual({
      source: INCLUDING,
      contextDir: path.resolve(docA),
      policy: 'unrestricted',
    });
  });

  it('renders it in that folder, once per folder', async () => {
    const hashA = hashOf(
      registerDiagram('plantuml', INCLUDING, docA, 'unrestricted'),
    );
    const hashB = hashOf(
      registerDiagram('plantuml', INCLUDING, docB, 'unrestricted'),
    );
    expect(hashA).not.toBe(hashB);

    const entryA = recallDiagramSource(hashA);
    const entryB = recallDiagramSource(hashB);
    expect(await renderDiagramToSvg('plantuml', entryA!, 'unrestricted')).toBe(
      `<svg>${path.resolve(docA)}</svg>`,
    );
    expect(await renderDiagramToSvg('plantuml', entryB!, 'unrestricted')).toBe(
      `<svg>${path.resolve(docB)}</svg>`,
    );
    // Cached per folder: no second render, and neither serves the other.
    expect(await renderDiagramToSvg('plantuml', entryA!, 'unrestricted')).toBe(
      `<svg>${path.resolve(docA)}</svg>`,
    );
    expect(renderPlantUmlFromSource).toHaveBeenCalledTimes(2);
  });

  it('renders PlantUML that names no include in its folder too, for images and themes', async () => {
    const image = '@startuml\nA : <img:logo.png>\n@enduml\n';
    const hash = hashOf(
      registerDiagram('plantuml', image, docA, 'unrestricted'),
    );
    expect(hash).toBe(diagramKey('plantuml', image, docA, 'unrestricted'));
    expect(
      await renderDiagramToSvg(
        'plantuml',
        recallDiagramSource(hash)!,
        'unrestricted',
      ),
    ).toBe(`<svg>${path.resolve(docA)}</svg>`);
  });

  it('keeps folder-free hashes for Mermaid, which reads no files', () => {
    expect(
      hashOf(registerDiagram('mermaid', 'graph LR', docA, 'unrestricted')),
    ).toBe(diagramKey('mermaid', 'graph LR', undefined, 'unrestricted'));
    expect(
      recallDiagramSource(
        diagramKey('mermaid', 'graph LR', undefined, 'unrestricted'),
      ),
    ).toEqual({
      source: 'graph LR',
      policy: 'unrestricted',
    });
  });

  it('inlines the render in that folder for exports, or the source when it fails', async () => {
    const ok = registerDiagram('plantuml', INCLUDING, docA, 'unrestricted');
    const failing = registerDiagram(
      'mermaid',
      'graph <bad>',
      docA,
      'unrestricted',
    );
    renderMermaidFromSource.mockResolvedValue(null);
    const html = await renderEmbeddedDiagrams(
      `${ok}${failing}<!--DIAGRAM:plantuml:${'f'.repeat(64)}-->`,
      'unrestricted',
    );
    expect(html).toContain(
      `<div class="embedded-diagram-rendered" data-type="plantuml"><svg>${path.resolve(docA)}</svg></div>`,
    );
    expect(html).toContain('mermaid render failed');
    expect(html).toContain('graph &lt;bad&gt;');
    // An unknown hash is left as it is.
    expect(html).toContain(`<!--DIAGRAM:plantuml:${'f'.repeat(64)}-->`);
    expect(renderPlantUmlFromSource).toHaveBeenCalledWith(
      INCLUDING,
      path.resolve(docA),
      'unrestricted',
    );
  });

  it('answers null (and logs) when a renderer throws', async () => {
    const error = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    renderMermaidFromSource.mockRejectedValue(new Error('boom'));
    expect(
      await renderDiagramToSvg(
        'mermaid',
        { source: 'graph X' },
        'unrestricted',
      ),
    ).toBeNull();
    expect(
      await renderDiagramToSvg('graphviz', { source: 'x' }, 'unrestricted'),
    ).toBeNull();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("inlines `$'`, `$&` and `$$` in a render or a failed source literally", async () => {
    const ok = registerDiagram(
      'plantuml',
      '@startuml\nA -> B\n@enduml',
      docA,
      'unrestricted',
    );
    const failing = registerDiagram(
      'mermaid',
      "graph $' $& $$",
      docA,
      'unrestricted',
    );
    renderPlantUmlFromSource.mockResolvedValue("<svg>$' $& $$ $`</svg>");
    renderMermaidFromSource.mockResolvedValue(null);
    const html = await renderEmbeddedDiagrams(
      `<p>a</p>${ok}${failing}<p>z</p>`,
      'unrestricted',
    );
    expect(html).toContain("<svg>$' $& $$ $`</svg>");
    expect(html).toContain('graph $&#39; $&amp; $$');
    expect(html.endsWith('</div>\n<p>z</p>')).toBe(true);
  });

  it("renders PlantUML under the requester's policy, each cached under its own key", async () => {
    const entry = recallDiagramSource(
      hashOf(registerDiagram('plantuml', INCLUDING, docA, 'unrestricted')),
    )!;
    renderPlantUmlFromSource.mockImplementation(
      (_s: string, _dir: string, policy: string) =>
        Promise.resolve(`<svg>${policy}</svg>`),
    );
    // An unrestricted render is never served to a restricted caller, nor
    // the other way round; each is rendered once.
    expect(await renderDiagramToSvg('plantuml', entry, 'unrestricted')).toBe(
      '<svg>unrestricted</svg>',
    );
    expect(await renderDiagramToSvg('plantuml', entry, 'restricted')).toBe(
      '<svg>restricted</svg>',
    );
    expect(await renderDiagramToSvg('plantuml', entry, 'unrestricted')).toBe(
      '<svg>unrestricted</svg>',
    );
    expect(await renderDiagramToSvg('plantuml', entry, 'restricted')).toBe(
      '<svg>restricted</svg>',
    );
    expect(renderPlantUmlFromSource).toHaveBeenCalledTimes(2);
    const html = await renderEmbeddedDiagrams(
      registerDiagram('plantuml', INCLUDING, docA, 'unrestricted'),
      'restricted',
    );
    expect(html).toContain('<svg>restricted</svg>');
  });

  it('registers each policy under its own hash, and renders at the narrower of registered and asking', async () => {
    renderPlantUmlFromSource.mockImplementation(
      (_s: string, _dir: string, policy: string) =>
        Promise.resolve(`<svg>${policy}</svg>`),
    );
    const open = hashOf(
      registerDiagram('plantuml', INCLUDING, docA, 'unrestricted'),
    );
    const closed = hashOf(
      registerDiagram('plantuml', INCLUDING, docA, 'restricted'),
    );
    expect(closed).not.toBe(open);
    expect(recallDiagramSource(closed)).toMatchObject({ policy: 'restricted' });
    // Registered restricted (by an MCP key): restricted for everyone.
    expect(
      await renderDiagramToSvg(
        'plantuml',
        recallDiagramSource(closed)!,
        'unrestricted',
      ),
    ).toBe('<svg>restricted</svg>');
    // Registered unrestricted, asked for by an MCP key: restricted.
    expect(
      await renderDiagramToSvg(
        'plantuml',
        recallDiagramSource(open)!,
        'restricted',
      ),
    ).toBe('<svg>restricted</svg>');
    expect(
      await renderDiagramToSvg(
        'plantuml',
        recallDiagramSource(open)!,
        'unrestricted',
      ),
    ).toBe('<svg>unrestricted</svg>');
  });

  it('shares one Mermaid render between policies (Mermaid reads no files)', async () => {
    renderMermaidFromSource.mockResolvedValue('<svg>m</svg>');
    await renderDiagramToSvg('mermaid', { source: 'graph M' }, 'unrestricted');
    await renderDiagramToSvg('mermaid', { source: 'graph M' }, 'restricted');
    expect(renderMermaidFromSource).toHaveBeenCalledTimes(1);
  });

  it('leaves HTML without placeholders untouched', async () => {
    expect(await renderEmbeddedDiagrams('<p>x</p>', 'unrestricted')).toBe(
      '<p>x</p>',
    );
  });
});
