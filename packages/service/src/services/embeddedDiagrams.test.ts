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
    const placeholder = registerDiagram('plantuml', INCLUDING, docA);
    const hash = hashOf(placeholder);
    expect(hash).toBe(diagramKey('plantuml', INCLUDING, docA));
    expect(placeholder).toContain(`<!--DIAGRAM:plantuml:${hash}-->`);
    expect(recallDiagramSource(hash)).toEqual({
      source: INCLUDING,
      contextDir: path.resolve(docA),
    });
  });

  it('renders it in that folder, once per folder', async () => {
    const hashA = hashOf(registerDiagram('plantuml', INCLUDING, docA));
    const hashB = hashOf(registerDiagram('plantuml', INCLUDING, docB));
    expect(hashA).not.toBe(hashB);

    const entryA = recallDiagramSource(hashA);
    const entryB = recallDiagramSource(hashB);
    expect(await renderDiagramToSvg('plantuml', entryA!)).toBe(
      `<svg>${path.resolve(docA)}</svg>`,
    );
    expect(await renderDiagramToSvg('plantuml', entryB!)).toBe(
      `<svg>${path.resolve(docB)}</svg>`,
    );
    // Cached per folder: no second render, and neither serves the other.
    expect(await renderDiagramToSvg('plantuml', entryA!)).toBe(
      `<svg>${path.resolve(docA)}</svg>`,
    );
    expect(renderPlantUmlFromSource).toHaveBeenCalledTimes(2);
  });

  it('renders PlantUML that names no include in its folder too, for images and themes', async () => {
    const image = '@startuml\nA : <img:logo.png>\n@enduml\n';
    const hash = hashOf(registerDiagram('plantuml', image, docA));
    expect(hash).toBe(diagramKey('plantuml', image, docA));
    expect(
      await renderDiagramToSvg('plantuml', recallDiagramSource(hash)!),
    ).toBe(`<svg>${path.resolve(docA)}</svg>`);
  });

  it('keeps folder-free hashes for Mermaid, which reads no files', () => {
    expect(hashOf(registerDiagram('mermaid', 'graph LR', docA))).toBe(
      diagramKey('mermaid', 'graph LR'),
    );
    expect(recallDiagramSource(diagramKey('mermaid', 'graph LR'))).toEqual({
      source: 'graph LR',
    });
  });

  it('inlines the render in that folder for exports, or the source when it fails', async () => {
    const ok = registerDiagram('plantuml', INCLUDING, docA);
    const failing = registerDiagram('mermaid', 'graph <bad>', docA);
    renderMermaidFromSource.mockResolvedValue(null);
    const html = await renderEmbeddedDiagrams(
      `${ok}${failing}<!--DIAGRAM:plantuml:${'f'.repeat(64)}-->`,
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
    );
  });

  it('answers null (and logs) when a renderer throws', async () => {
    const error = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    renderMermaidFromSource.mockRejectedValue(new Error('boom'));
    expect(
      await renderDiagramToSvg('mermaid', { source: 'graph X' }),
    ).toBeNull();
    expect(await renderDiagramToSvg('graphviz', { source: 'x' })).toBeNull();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("inlines `$'`, `$&` and `$$` in a render or a failed source literally", async () => {
    const ok = registerDiagram('plantuml', '@startuml\nA -> B\n@enduml', docA);
    const failing = registerDiagram('mermaid', "graph $' $& $$", docA);
    renderPlantUmlFromSource.mockResolvedValue("<svg>$' $& $$ $`</svg>");
    renderMermaidFromSource.mockResolvedValue(null);
    const html = await renderEmbeddedDiagrams(
      `<p>a</p>${ok}${failing}<p>z</p>`,
    );
    expect(html).toContain("<svg>$' $& $$ $`</svg>");
    expect(html).toContain('graph $&#39; $&amp; $$');
    expect(html.endsWith('</div>\n<p>z</p>')).toBe(true);
  });

  it('leaves HTML without placeholders untouched', async () => {
    expect(await renderEmbeddedDiagrams('<p>x</p>')).toBe('<p>x</p>');
  });
});
