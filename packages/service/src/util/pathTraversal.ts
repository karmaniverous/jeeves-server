/**
 * Whether a path has a `..` segment, between either separator: such a path can resolve outside the location it appears to address. Pure.
 *
 * @packageDocumentation
 */

/**
 * True when a path contains a `..` segment (either separator).
 *
 * @param contentPath - A decoded path (route, request body or link).
 * @returns Whether it does.
 */
export function hasTraversalSegment(contentPath: string): boolean {
  return contentPath.split(/[\\/]/).some((segment) => segment === '..');
}
