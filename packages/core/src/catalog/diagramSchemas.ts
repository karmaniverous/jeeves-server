/**
 * Schemas of the `renderDiagram` entry (Decision 41, next-api.md): a Mermaid or PlantUML diagram from a browse path or from source text (exactly one), to PNG or SVG. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { CONFIG_LIMIT_CEILINGS } from './limits.js';

/**
 * Largest `renderDiagram` body (bytes), a fixed catalog ceiling (Decision
 * 53): a source at `diagrams.render.maxSourceBytes`' ceiling written as
 * JSON, each byte taking at most six characters (`\u00XX`, a control
 * character), plus 64 KiB for the other fields. So any source config allows
 * reaches the route, which answers one over the configured limit with 413
 * `SERVER_TOO_LARGE` (T30, #351 owner decision 2; before T30, Fastify's
 * 1 MiB default refused a source near the ceiling).
 */
export const RENDER_DIAGRAM_BODY_LIMIT =
  6 * CONFIG_LIMIT_CEILINGS.diagramsRenderMaxSourceBytes + 64 * 1024;

/** `renderDiagram` body. */
export const renderDiagramBodySchema = z
  .object({
    /** The diagram language. */
    type: z.enum(['mermaid', 'plantuml']).describe('Diagram language.'),
    /** Browse path of a file holding the diagram source. */
    path: z
      .string()
      .optional()
      .describe(
        'Browse path of a file holding the diagram source (e.g. /j/docs/flow.puml). Send exactly one of path and source.',
      ),
    /** The diagram source text. */
    source: z
      .string()
      .optional()
      .describe('Diagram source text. Send exactly one of path and source.'),
    /** Output format; `png` by default. */
    format: z
      .enum(['svg', 'png'])
      .optional()
      .describe('png (default): an image; svg: the SVG document.'),
  })
  .refine((body) => (body.path === undefined) !== (body.source === undefined), {
    error: 'Send exactly one of path and source.',
  });
