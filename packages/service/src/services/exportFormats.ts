/**
 * The export formats this host can produce, in one place for the export routes, `linkInfo` and `/status` (#283): document formats, directory archive formats, and each diagram engine's formats (PlantUML's depend on whether a local jar is configured). Reads config.
 *
 * @packageDocumentation
 */

import { getConfig } from '../config/index.js';

/** A diagram rendering engine. */
export type DiagramEngine = 'mermaid' | 'plantuml';

/** Formats a Markdown document exports as. */
export const DOCUMENT_FORMATS = ['pdf', 'docx'] as const;

/** Formats a directory exports as (insiders only). */
export const ARCHIVE_FORMATS = ['zip', 'tar'] as const;

/** Mermaid renders in Chrome, which produces all three. */
const MERMAID_FORMATS: readonly string[] = ['svg', 'png', 'pdf'];

/** What a PlantUML server produces. */
const PLANTUML_SERVER_FORMATS: readonly string[] = ['svg', 'png'];

/** What the local PlantUML jar produces. */
const PLANTUML_JAR_FORMATS: readonly string[] = ['svg', 'png', 'pdf', 'eps'];

/**
 * Every format a diagram is ever cached in, whatever the host: what clearing
 * a diagram's cache removes.
 */
export const ALL_DIAGRAM_FORMATS: readonly string[] = [
  ...new Set([...MERMAID_FORMATS, ...PLANTUML_JAR_FORMATS]),
];

/**
 * The formats a diagram engine can produce on this host.
 *
 * @param engine - The engine.
 * @returns Its formats, `svg` (the default) first.
 */
export function diagramFormats(engine: DiagramEngine): readonly string[] {
  if (engine === 'mermaid') return MERMAID_FORMATS;
  return getConfig().plantuml.jarPath
    ? PLANTUML_JAR_FORMATS
    : PLANTUML_SERVER_FORMATS;
}

/**
 * Every format at least one diagram engine can produce on this host, for
 * `/status`; a given file's formats come from `linkInfo`.
 *
 * @returns The formats, without duplicates.
 */
export function anyDiagramFormats(): string[] {
  return [
    ...new Set([...diagramFormats('mermaid'), ...diagramFormats('plantuml')]),
  ];
}
