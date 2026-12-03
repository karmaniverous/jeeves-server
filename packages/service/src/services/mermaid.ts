/**
 * Mermaid diagram rendering service.
 *
 * Uses the \@mermaid-js/mermaid-cli programmatic API with the server's
 * configured Chrome. Every render writes into a private temp directory that
 * is removed afterwards; nothing is ever written next to the source file.
 * Every render runs in a slot of the shared render pool (`renderPool.ts`).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { getConfig } from '../config/index.js';
import { inRenderSlot } from './renderPool.js';

/** Output formats mermaid-cli can produce. */
export type MermaidFormat = 'svg' | 'png' | 'pdf';

/**
 * Mermaid configuration of every render: `securityLevel: 'strict'`, set
 * explicitly rather than left to mermaid-cli's default, since
 * `renderDiagram` renders arbitrary source in Chrome on the server
 * (next-content-safety.md, Mermaid in renderDiagram).
 */
const BASE_CONFIG = { securityLevel: 'strict' } as const;

/**
 * Mermaid configuration of SVG renders: labels as SVG text, not HTML in
 * `foreignObject`, which the sanitizer removes (Decision 54), so SVG
 * labels survive it. PNG and PDF keep Mermaid's other defaults.
 */
const SVG_CONFIG = { ...BASE_CONFIG, htmlLabels: false } as const;

/**
 * Render `inFile` to `<temp dir>/diagram.<format>` in a render slot and
 * return the bytes, or null when the render fails, produces no output or
 * gets no slot in time. The temp directory is removed on success and
 * failure. `signal` gives up waiting for a slot.
 */
async function renderInTempDir(
  format: MermaidFormat,
  inFileFor: (tmpDir: string) => string,
  signal?: AbortSignal,
): Promise<Buffer | null> {
  const config = getConfig();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmd-'));
  const outFile = path.join(tmpDir, `diagram.${format}`);

  try {
    const inFile = inFileFor(tmpDir);

    // Dynamic import to avoid loading puppeteer at module parse time
    const { run } = await import('@mermaid-js/mermaid-cli');

    // mermaid-cli launches Chrome and closes it before `run` settles.
    await inRenderSlot(
      () =>
        run(inFile, outFile as `${string}.${MermaidFormat}`, {
          quiet: true,
          outputFormat: format,
          puppeteerConfig: {
            executablePath: config.chromePath,
            headless: 'shell',
            args: ['--no-sandbox', '--disable-setuid-sandbox'],
          },
          parseMMDOptions: {
            backgroundColor: 'white',
            viewport: { width: 1600, height: 1200, deviceScaleFactor: 2 },
            mermaidConfig: format === 'svg' ? SVG_CONFIG : BASE_CONFIG,
          },
        }),
      signal,
    );

    return fs.existsSync(outFile) ? fs.readFileSync(outFile) : null;
  } catch (err) {
    console.error('[mermaid] render failed:', (err as Error).message);
    return null;
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

/**
 * Render Mermaid source string to SVG via the mermaid-cli programmatic API.
 *
 * Uses the server's configured chromePath via puppeteerConfig.executablePath,
 * avoiding a separate Chromium download.
 *
 * Returns null on failure.
 */
export async function renderMermaidFromSource(
  source: string,
): Promise<string | null> {
  const svg = await renderMermaidSourceToBuffer(source, 'svg');
  return svg ? svg.toString('utf8') : null;
}

/**
 * Render Mermaid source text to a format (`renderDiagram`), from a file in
 * a private temp directory.
 *
 * @param source - The diagram source.
 * @param format - Output format.
 * @param signal - Gives up waiting for a render slot.
 * @returns The bytes, or null on failure.
 */
export function renderMermaidSourceToBuffer(
  source: string,
  format: MermaidFormat,
  signal?: AbortSignal,
): Promise<Buffer | null> {
  return renderInTempDir(
    format,
    (tmpDir) => {
      const inFile = path.join(tmpDir, 'diagram.mmd');
      fs.writeFileSync(inFile, source, 'utf8');
      return inFile;
    },
    signal,
  );
}

/**
 * Render a .mmd file to SVG string.
 * Returns null on failure.
 */
export async function renderMermaidSvg(
  inputPath: string,
): Promise<string | null> {
  const source = fs.readFileSync(inputPath, 'utf8');
  return renderMermaidFromSource(source);
}

/**
 * Render a .mmd file to the specified format and return the bytes.
 * Output goes to a private temp directory that is removed afterwards, so
 * files beside the source are never created or overwritten (#281).
 * Returns null on failure.
 */
export async function renderMermaidToBuffer(
  inputPath: string,
  format: MermaidFormat,
): Promise<Buffer | null> {
  const resolved = path.resolve(inputPath);
  return renderInTempDir(format, () => resolved);
}
