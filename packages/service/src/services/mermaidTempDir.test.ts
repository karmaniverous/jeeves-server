import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const runMock = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({ mmdPath: '' }));

vi.mock('@mermaid-js/mermaid-cli', () => ({ run: runMock }));
vi.mock('../config/index.js', () => ({
  // Any existing file passes the Chrome check; the renderer is mocked.
  getConfig: () => ({
    chromePath: process.execPath,
    roots: {},
    diagrams: { render: { timeoutMs: 30_000, maxConcurrent: 4 } },
  }),
}));
vi.mock('./diagramCache.js', () => ({
  diagramKey: () => 'key',
  getCachedDiagramBuffer: () => null,
  cacheDiagramBuffer: vi.fn(),
}));
vi.mock('../util/platform.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getRoots: () => [],
  urlPathToFs: () => state.mmdPath,
}));

const { renderMermaidToBuffer } = await import('./mermaid.js');

/** Fake mermaid-cli run: writes `rendered-<format>` to the output path. */
function renderOk() {
  runMock.mockImplementation((_in: string, out: string) => {
    fs.writeFileSync(out, `rendered-${path.extname(out)}`);
    return Promise.resolve();
  });
}

let srcDir: string;

beforeEach(() => {
  srcDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmd-src-'));
  state.mmdPath = path.join(srcDir, 'x.mmd');
  fs.writeFileSync(state.mmdPath, 'graph TD; A-->B');
  fs.writeFileSync(path.join(srcDir, 'x.svg'), 'hand-edited svg');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  runMock.mockReset();
  vi.restoreAllMocks();
  fs.rmSync(srcDir, { recursive: true, force: true });
});

describe('renderMermaidToBuffer (#281)', () => {
  it(
    "renders SVG labels as SVG text (Decision 54), and every format with securityLevel 'strict'",
    {
      meta: {
        harm: 'access',
        catches:
          'A diagram in a document can run scripts, because it is drawn without the strict setting.',
      },
    },
    async () => {
      renderOk();
      await renderMermaidToBuffer(state.mmdPath, 'svg');
      await renderMermaidToBuffer(state.mmdPath, 'png');
      const optionsOf = (call: number) =>
        (
          runMock.mock.calls[call] as [
            string,
            string,
            { parseMMDOptions: object },
          ]
        )[2].parseMMDOptions;
      expect(optionsOf(0)).toMatchObject({
        mermaidConfig: { securityLevel: 'strict', htmlLabels: false },
      });
      expect(optionsOf(1)).toMatchObject({
        mermaidConfig: { securityLevel: 'strict' },
      });
      expect(optionsOf(1)).not.toHaveProperty('mermaidConfig.htmlLabels');
    },
  );
});
