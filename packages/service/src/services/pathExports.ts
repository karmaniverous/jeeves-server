/**
 * The exports a path has on this host, and the route that makes each: archives of a folder, a diagram's formats, PDF and DOCX of a Markdown document. `linkInfo` lists them and `downloadLink` signs them, so both agree with what the export routes accept. Reads config and the file system; may ask the watcher.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import { PLANTUML_EXTS } from '../util/fileDetection.js';
import {
  ARCHIVE_FORMATS,
  type DiagramEngine,
  diagramFormats,
  DOCUMENT_FORMATS,
} from './exportFormats.js';
import {
  loadMarkdownDocument,
  type LoadMarkdownOptions,
} from './markdownDocument.js';

/** What a path exports as. */
export interface PathExports {
  /** The route under `/api/`. */
  route: 'export' | 'mermaid-export' | 'plantuml-export';
  /** The formats it takes for this path. */
  formats: readonly string[];
}

/** A diagram source's engine and export route, by extension. */
function diagramRoute(
  ext: string,
): { engine: DiagramEngine; route: PathExports['route'] } | null {
  if (ext === '.mmd') return { engine: 'mermaid', route: 'mermaid-export' };
  if (PLANTUML_EXTS.includes(ext))
    return { engine: 'plantuml', route: 'plantuml-export' };
  return null;
}

/**
 * The exports of an existing path.
 *
 * @param fsPath - Its file system path.
 * @param options - `requireWatcher`: throw when only the watcher could say,
 *   and it can't be reached (default: no exports then).
 * @returns Them, or null for a file that has none.
 */
export async function pathExports(
  fsPath: string,
  options: LoadMarkdownOptions = {},
): Promise<PathExports | null> {
  // Archives, in every format export accepts (#294).
  if (fs.statSync(fsPath).isDirectory())
    return { route: 'export', formats: ARCHIVE_FORMATS };
  const diagram = diagramRoute(path.extname(fsPath).toLowerCase());
  // Only what the engine can produce on this host (#283).
  if (diagram)
    return { route: diagram.route, formats: diagramFormats(diagram.engine) };
  // Whatever export accepts: native or watcher-rendered Markdown.
  return (await loadMarkdownDocument(fsPath, options))
    ? { route: 'export', formats: DOCUMENT_FORMATS }
    : null;
}
