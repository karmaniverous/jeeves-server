/**
 * Tests for diagram export route handlers.
 *
 * Validates the cache-first rendering pipeline shared by Mermaid and PlantUML
 * handlers, and the path resolution + error bodies for both routes.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { catalogRoutes } from '../../testing/catalogRoutes.js';
import { serverError, testApp } from '../../testing/testApp.js';

// Mock config before importing the module under test
const tmpDir = path.join(tmpdir(), `diagramExport-test-${String(Date.now())}`);

/** Chrome path for the next test: any existing file passes the check. */
let chromePath = process.execPath;
/** PlantUML jar for the next test: with one, PDF and EPS are offered. */
let jarPath: string | undefined;

vi.mock('../../config/index.js', () => ({
  getConfig: () => ({ roots: {}, chromePath, plantuml: { jarPath } }),
}));

vi.mock('../../services/diagramCache.js', () => {
  const cache: Record<string, Buffer> = {};
  return {
    diagramKey: (engine: string, source: string) => `${engine}:${source}`,
    policyKey: (key: string, _engine: string, policy: string) =>
      `${key}:${policy}`,
    getCachedDiagramBuffer: (key: string, format: string) =>
      cache[`${key}:${format}`] ?? null,
    cacheDiagramBuffer: (key: string, buffer: Buffer, format: string) => {
      cache[`${key}:${format}`] = buffer;
    },
  };
});

vi.mock('../../services/mermaid.js', () => ({
  renderMermaidToBuffer: vi.fn(),
}));

vi.mock('../../services/plantuml.js', () => ({
  renderPlantUmlToBuffer: vi.fn(),
}));

const { diagramExportHandlers } = await import('./diagramExport.js');
const { renderMermaidToBuffer } = await import('../../services/mermaid.js');
const { renderPlantUmlToBuffer } = await import('../../services/plantuml.js');
const platformMod = await import('../../util/platform.js');

let app: FastifyInstance;

beforeEach(async () => {
  fs.mkdirSync(tmpDir, { recursive: true });
  chromePath = process.execPath;
  jarPath = undefined;
  vi.clearAllMocks();
  app = testApp();
  await app.register(catalogRoutes(diagramExportHandlers));
  await app.ready();
});

afterEach(async () => {
  await app.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

/** GET a route; status and parsed body. */
async function get(url: string) {
  const res = await app.inject({ method: 'GET', url });
  return { status: res.statusCode, body: res.json<unknown>() };
}

/** Write a diagram source in the temp dir and resolve every path to it. */
function diagramFile(name: string, source: string): void {
  const filePath = path.join(tmpDir, name);
  fs.writeFileSync(filePath, source);
  vi.spyOn(platformMod, 'urlPathToFs').mockReturnValue(filePath);
}

describe('diagramExportRoutes', () => {
  it.each(['mermaid', 'plantuml'])(
    'answers SERVER_INVALID_PATH when no path is provided (%s)',
    async (engine) => {
      expect(await get(`/api/${engine}-export/`)).toEqual({
        status: 400,
        body: serverError('SERVER_INVALID_PATH', 'Path required'),
      });
    },
  );

  it.each([
    ['mermaid', 'nonexistent.mmd', 'Mermaid file not found'],
    ['plantuml', 'nonexistent.puml', 'PlantUML file not found'],
  ])(
    'answers SERVER_NOT_FOUND for a missing file (%s)',
    async (engine, file, message) => {
      vi.spyOn(platformMod, 'urlPathToFs').mockReturnValue(
        path.join(tmpDir, file),
      );
      expect(await get(`/api/${engine}-export/${file}`)).toEqual({
        status: 404,
        body: serverError('SERVER_NOT_FOUND', message),
      });
    },
  );

  it('answers SERVER_NOT_FOUND for a path under no root', async () => {
    vi.spyOn(platformMod, 'urlPathToFs').mockReturnValue(null);
    expect(await get('/api/mermaid-export/x.mmd')).toEqual({
      status: 404,
      body: serverError('SERVER_NOT_FOUND', 'Not found'),
    });
  });

  it('answers SERVER_EXPORT_FAILED when the mermaid render returns null', async () => {
    diagramFile('test.mmd', 'graph TD; A-->B');
    vi.mocked(renderMermaidToBuffer).mockResolvedValue(null);
    expect(await get('/api/mermaid-export/test.mmd?format=svg')).toEqual({
      status: 502,
      body: serverError('SERVER_EXPORT_FAILED', 'Mermaid render failed'),
    });
  });

  it('answers SERVER_CHROME_UNAVAILABLE for mermaid without Chrome, rendering nothing', async () => {
    chromePath = path.join(tmpDir, 'no-chrome');
    diagramFile('nochrome.mmd', 'graph TD; C-->D');
    expect(await get('/api/mermaid-export/nochrome.mmd?format=svg')).toEqual({
      status: 503,
      body: serverError(
        'SERVER_CHROME_UNAVAILABLE',
        'Export unavailable: Chrome could not be started (check chromePath)',
      ),
    });
    expect(renderMermaidToBuffer).not.toHaveBeenCalled();
  });

  it('answers SERVER_EXPORT_FAILED when the plantuml render returns null', async () => {
    diagramFile('test.puml', '@startuml\nA -> B\n@enduml');
    vi.mocked(renderPlantUmlToBuffer).mockResolvedValue(null);
    expect(await get('/api/plantuml-export/test.puml?format=svg')).toEqual({
      status: 502,
      body: serverError('SERVER_EXPORT_FAILED', 'Plantuml render failed'),
    });
  });

  it.each([
    [
      'mermaid',
      'a.mmd',
      'gif',
      'Mermaid diagrams export as svg, png, pdf, not gif',
    ],
    [
      'plantuml',
      'a.puml',
      'pdf',
      'PlantUML diagrams export as svg, png, not pdf',
    ],
    [
      'plantuml',
      'a.puml',
      'eps',
      'PlantUML diagrams export as svg, png, not eps',
    ],
  ])(
    '#283: answers SERVER_EXPORT_UNSUPPORTED for a format %s cannot produce (%s?format=%s), rendering nothing',
    async (engine, file, format, message) => {
      diagramFile(file, 'source');
      expect(
        await get(`/api/${engine}-export/${file}?format=${format}`),
      ).toEqual({
        status: 400,
        body: serverError('SERVER_EXPORT_UNSUPPORTED', message),
      });
      expect(renderMermaidToBuffer).not.toHaveBeenCalled();
      expect(renderPlantUmlToBuffer).not.toHaveBeenCalled();
    },
  );

  it('#283: renders the asked format when the engine produces it, SVG when none is asked', async () => {
    jarPath = '/tools/plantuml.jar';
    diagramFile('jar.puml', '@startuml\nG -> H\n@enduml');
    vi.mocked(renderPlantUmlToBuffer).mockResolvedValue(Buffer.from('%PDF'));
    const pdf = await app.inject({
      method: 'GET',
      url: '/api/plantuml-export/jar.puml?format=eps',
    });
    expect(pdf.statusCode).toBe(200);
    expect(vi.mocked(renderPlantUmlToBuffer).mock.calls[0][1]).toBe('eps');
    expect(pdf.headers['content-disposition']).toContain('jar.eps');

    const svg = await app.inject({
      method: 'GET',
      url: '/api/plantuml-export/jar.puml',
    });
    expect(svg.statusCode).toBe(200);
    expect(vi.mocked(renderPlantUmlToBuffer).mock.calls[1][1]).toBe('svg');

    // Only the SVG is sandboxed (Decision 51).
    expect(svg.headers['content-security-policy']).toBe('sandbox');
    expect(svg.headers['x-content-type-options']).toBe('nosniff');
    expect(pdf.headers).not.toHaveProperty('content-security-policy');
    expect(pdf.headers).not.toHaveProperty('x-content-type-options');
  });

  it('serves PlantUML without Chrome (it renders on a PlantUML server)', async () => {
    chromePath = path.join(tmpDir, 'no-chrome');
    diagramFile('ok.puml', '@startuml\nE -> F\n@enduml');
    vi.mocked(renderPlantUmlToBuffer).mockResolvedValue(Buffer.from('<svg/>'));
    const res = await app.inject({
      method: 'GET',
      url: '/api/plantuml-export/ok.puml?format=svg',
    });
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe('<svg/>');
  });
});
