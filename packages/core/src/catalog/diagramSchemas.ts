/**
 * Schemas of the `renderDiagram` entry (Decision 41, next-api.md): a Mermaid or PlantUML diagram from a browse path or from source text (exactly one), to PNG or SVG. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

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
