/**
 * The version of the server's rendered output (Decision 54): part of the
 * cache key of everything cached from a render (exports, diagrams), so
 * nothing written by a renderer without the content-safety sanitizer, or
 * with another allow-list or diagram configuration, is served again. Pure.
 *
 * @packageDocumentation
 */

/**
 * The renderer version. Change it whenever the sanitizer's allow-list
 * (`sanitizePolicy.ts`) or the diagram render configuration changes what
 * a render contains.
 */
export const RENDERER_VERSION = 'sanitized-1';
