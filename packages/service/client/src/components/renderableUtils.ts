/**
 * Utility functions for determining if a file is renderable.
 */
import type { FileContent } from '@/lib/apiTypes';
import {
  MERMAID_EXTENSIONS,
  PLANTUML_EXTENSIONS,
} from '@/lib/diagramExtensions';

const RENDERABLE_EXTENSIONS = new Set([
  '.md',
  '.csv',
  '.svg',
  ...MERMAID_EXTENSIONS,
  ...PLANTUML_EXTENSIONS,
]);

export function isRenderable(file: FileContent): boolean {
  return (
    file.type === 'markdown' ||
    file.type === 'csv' ||
    file.type === 'svg' ||
    file.type === 'mermaid' ||
    file.type === 'plantuml' ||
    !!file.html
  );
}

export function isRenderableExt(reqPath: string): boolean {
  const ext = reqPath
    ? `.${reqPath.split('.').pop()?.toLowerCase() ?? ''}`
    : '';
  return RENDERABLE_EXTENSIONS.has(ext);
}
