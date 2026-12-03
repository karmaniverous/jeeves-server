/**
 * File type detection and content-type mapping
 */

import mime from 'mime-types';

/**
 * Override map for extensions where mime-types returns an incorrect or
 * unhelpful result for our use case.
 */
const OVERRIDES: Record<string, string> = {
  '.mmd': 'text/plain; charset=utf-8',
  '.puml': 'text/plain; charset=utf-8',
  '.plantuml': 'text/plain; charset=utf-8',
  '.pu': 'text/plain; charset=utf-8',
  '.log': 'text/plain; charset=utf-8',
  '.jsonl': 'text/plain; charset=utf-8',
};

/** Extensions of native Markdown documents (#284). */
export const MARKDOWN_EXTS: readonly string[] = ['.md', '.markdown'];

/** PlantUML source extensions. */
export const PLANTUML_EXTS: readonly string[] = ['.puml', '.plantuml', '.pu'];

/** Bytes looked at to tell text: a NUL byte among them means binary. */
export const TEXT_SNIFF_BYTES = 8192;

/**
 * Detect if a buffer looks like text (no null bytes in its first
 * {@link TEXT_SNIFF_BYTES})
 */
export function looksLikeText(buffer: Buffer): boolean {
  const checkSize = Math.min(buffer.length, TEXT_SNIFF_BYTES);
  for (let i = 0; i < checkSize; i++) {
    if (buffer[i] === 0) return false;
  }
  return true;
}

/**
 * Get content type for a file extension (with leading dot, e.g. '.md')
 */
export function getContentType(ext: string): string {
  const dotExt = ext.startsWith('.') ? ext : `.${ext}`;
  if (OVERRIDES[dotExt.toLowerCase()]) return OVERRIDES[dotExt.toLowerCase()];
  // mime-types expects extension without the dot
  return mime.contentType(dotExt.slice(1)) || 'application/octet-stream';
}

/**
 * Standard content-type map for diagram export formats.
 */
export const DIAGRAM_CONTENT_TYPES: Record<string, string> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  pdf: 'application/pdf',
  eps: 'application/postscript',
  txt: 'text/plain; charset=utf-8',
  latex: 'application/x-latex',
};

/**
 * Map file extensions to highlight.js language identifiers.
 */
/**
 * Check if a content type should be displayed inline
 */
export function isInlineType(contentType: string): boolean {
  const inlineTypes = [
    'image/',
    'video/',
    'audio/',
    'text/',
    'application/pdf',
    'application/json',
    'application/xml',
  ];
  return inlineTypes.some((type) => contentType.startsWith(type));
}
