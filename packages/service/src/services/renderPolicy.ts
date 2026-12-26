/**
 * PlantUML render policies (Decisions 52, 60, 61, 80; T11 owner decision 2026-12-01): `unrestricted` runs the jar with the `UNSECURE` profile, as every render did before 3.17; `restricted` runs it with `INTERNET` and no local file, so URL includes and the bundled library work and no file on the host can be included. Renders an MCP key triggers, and every `renderDiagram`, are restricted; all others are unrestricted. Pure.
 *
 * @remarks
 * PlantUML's `plantuml.allowlist.path` can't fence local includes: it
 * compares the include's unnormalised path with each listed folder by string
 * prefix, so `..` (also computed at render time) or a sibling folder whose
 * name starts with a listed one gets through (PlantUML 1.2026.2 and
 * 1.2026.10). A restricted render therefore lists no local folder at all.
 * Both lists PlantUML reads (`plantuml.include.path` and
 * `plantuml.allowlist.path`) are set on the command line to a value that
 * names no folder, the path delimiter twice (a lone `:` crashed jars before
 * 1.2026.10: PlantUML stripped a value that starts and ends with `:`), which wins over
 * `JAVA_TOOL_OPTIONS` and `PLANTUML_*` variables; `_JAVA_OPTIONS`, which
 * wins over the command line, is removed from a restricted render's
 * environment (`plantumlJar.ts`). An unrestricted render can read any file the server can:
 * tracked as GHSA-hchf.
 *
 * @packageDocumentation
 */

import path from 'node:path';

import { z } from 'zod';

/** A render policy. */
export const renderPolicySchema = z.enum(['unrestricted', 'restricted']);

/** A render policy: `unrestricted` (`UNSECURE`) or `restricted` (`INTERNET`, no local files). */
export type RenderPolicy = z.infer<typeof renderPolicySchema>;

/** The policy that reads no local file: MCP keys and `renderDiagram`. */
export const NARROWEST_RENDER_POLICY: RenderPolicy = 'restricted';

/**
 * The header the exporter's browser sends with the page's requests when the
 * export was asked for under the narrowest policy (Decision 231). It can only
 * narrow a render, so any caller may send it.
 */
export const RESTRICTED_RENDER_HEADER = 'x-jeeves-restricted-render';

/**
 * The narrower of two policies: restricted when either is.
 *
 * @param a - A policy.
 * @param b - Another.
 * @returns The narrower.
 */
export const narrowerPolicy = (
  a: RenderPolicy,
  b: RenderPolicy,
): RenderPolicy =>
  a === 'restricted' || b === 'restricted' ? 'restricted' : 'unrestricted';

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
  // Non-empty, naming no folder, and never a lone ':' (see above).
  const none = delimiter.repeat(2);
  return [
    '-DPLANTUML_SECURITY_PROFILE=INTERNET',
    `-Dplantuml.include.path=${none}`,
    `-Dplantuml.allowlist.path=${none}`,
  ];
}
