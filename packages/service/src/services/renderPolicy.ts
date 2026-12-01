/**
 * PlantUML render policies (Decisions 52, 60, 61, 71): `unrestricted` runs the jar with today's `UNSECURE` profile; `restricted` runs it with `INTERNET` and no local file allowed, so URL includes and the bundled library work and no file on the host can be included. Which policy a caller gets, and the jar arguments of each. Pure.
 *
 * @remarks
 * PlantUML's `plantuml.allowlist.path` can't fence local includes: it
 * compares the include's unnormalised path with each listed folder by string
 * prefix, so `..` (also computed at render time) or a sibling folder whose
 * name starts with a listed one gets through (PlantUML 1.2026.2 and
 * 1.2026.10). A restricted render therefore lists no local folder at all.
 * Both lists PlantUML reads (`plantuml.include.path` and
 * `plantuml.allowlist.path`) are set on the command line to a value that
 * names no folder, so an environment variable or `JAVA_TOOL_OPTIONS` can't
 * widen them.
 *
 * @packageDocumentation
 */

import path from 'node:path';

import { z } from 'zod';

import type { ScopeList } from '../auth/scopeAccess.js';

/** A render policy. */
export const renderPolicySchema = z.enum(['unrestricted', 'restricted']);

/** A render policy: `unrestricted` (`UNSECURE`) or `restricted` (`INTERNET`, no local files). */
export type RenderPolicy = z.infer<typeof renderPolicySchema>;

/** The policy that reads no local file: unknown callers and `renderDiagram`. */
export const NARROWEST_RENDER_POLICY: RenderPolicy = 'restricted';

/**
 * The policy of a caller with these scopes: unscoped callers keep today's
 * behaviour, any scope (an MCP key always has the fence) restricts.
 *
 * @param scopes - The caller's scope list (empty: unrestricted).
 * @returns The policy.
 */
export const renderPolicyOfScopes = (scopes: ScopeList): RenderPolicy =>
  scopes.length === 0 ? 'unrestricted' : 'restricted';

/**
 * The jar's security arguments under a policy, before `-jar`.
 *
 * @param policy - The policy.
 * @param delimiter - The path-list separator (the platform's by default).
 * @returns The `-D` arguments.
 */
export function jarSecurityArgs(
  policy: RenderPolicy,
  delimiter: string = path.delimiter,
): string[] {
  if (policy === 'unrestricted')
    return ['-DPLANTUML_SECURITY_PROFILE=UNSECURE'];
  return [
    '-DPLANTUML_SECURITY_PROFILE=INTERNET',
    // Non-empty and naming no folder: overrides the environment.
    `-Dplantuml.include.path=${delimiter}`,
    `-Dplantuml.allowlist.path=${delimiter}`,
  ];
}
