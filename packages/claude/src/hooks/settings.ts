/**
 * The hooks' settings by surface (Claude plugin spec §4.3), schema-first: in a cloud session (`CLAUDE_CODE_REMOTE` set) the environment's `JEEVES_*` variables only; elsewhere the plugin option, else the variable; the hooks' own defaults otherwise. Reads the environment it is given; no I/O.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { parseJson } from './json.js';

/** The environment a hook runs in. */
export type HookEnv = Readonly<Record<string, string | undefined>>;

/** A variable's text, unset when absent, empty or blank. */
const setText = z
  .string()
  .optional()
  .transform((value) =>
    value === undefined || value.trim() === '' ? undefined : value,
  );

/** The variables the settings come from, each unset when blank. */
const settingsEnvSchema = z.looseObject({
  CLAUDE_CODE_REMOTE: setText,
  CLAUDE_PLUGIN_OPTION_MCP_KEY: setText,
  CLAUDE_PLUGIN_OPTION_SHARE_TRANSCRIPTS: setText,
  CLAUDE_PLUGIN_OPTION_TRANSCRIPT_PROJECTS: setText,
  JEEVES_SHARE_TRANSCRIPTS: setText,
  JEEVES_TRANSCRIPT_PROJECTS: setText,
});

/** The settings a hook acts on (Claude plugin spec §4.3). */
export const hookSettingsSchema = z.strictObject({
  /** A cloud session: `CLAUDE_CODE_REMOTE` is set. */
  remote: z.boolean(),
  /** `share_transcripts`; default `false`. */
  shareTranscripts: z.boolean(),
  /**
   * `share_transcripts` is set, and off: nothing is sent from here, and nobody
   * is asked.
   */
  sharingOff: z.boolean(),
  /** `transcript_projects`: folders or globs; default none. */
  transcriptProjects: z.array(z.string().min(1)),
  /** `mcp_key`, locally only; never from a variable. */
  mcpKey: z.string().min(1).nullable(),
});

/** The settings a hook acts on. */
export type HookSettings = z.infer<typeof hookSettingsSchema>;

/**
 * A boolean setting's text.
 *
 * @param value - `true`, `1`, `yes` or `on` (any case) is on.
 * @returns Whether it is on; `false` when unset or anything else.
 */
const parseBoolean = (value: string | undefined): boolean =>
  value !== undefined && /^(true|1|yes|on)$/i.test(value.trim());

/**
 * Whether a boolean setting is off, not just unset.
 *
 * @param value - `false`, `0`, `no` or `off` (any case) is off.
 * @returns Whether it is off.
 */
const isOff = (value: string | undefined): boolean =>
  value !== undefined && /^(false|0|no|off)$/i.test(value.trim());

/**
 * A comma-separated list.
 *
 * @param value - The text.
 * @returns Its non-empty entries.
 */
const parseCommaList = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

/**
 * A `multiple` option, which Claude Code passes as one JSON-array string.
 * Text that isn't JSON (a bare path) reads as a comma-separated list.
 *
 * @param value - The option's text.
 * @returns Its non-empty entries, or `undefined` for JSON that isn't an
 *   array of strings.
 */
const parseOptionList = (value: string): string[] | undefined => {
  const json = parseJson(value);
  if (json === undefined) return parseCommaList(value);
  if (!Array.isArray(json) || !json.every((v) => typeof v === 'string'))
    return undefined;
  return json.map((v) => v.trim()).filter(Boolean);
};

/**
 * The settings, read by surface: in a cloud session the `JEEVES_*`
 * variables only; elsewhere the plugin option, else the variable, the key
 * from its option alone.
 *
 * @param env - The hook's environment.
 * @returns The settings, defaults applied.
 */
export const readSettings = (env: HookEnv): HookSettings => {
  const e = settingsEnvSchema.parse(env);
  const remote = e.CLAUDE_CODE_REMOTE !== undefined;
  const projects = e.CLAUDE_PLUGIN_OPTION_TRANSCRIPT_PROJECTS;
  const share = remote
    ? e.JEEVES_SHARE_TRANSCRIPTS
    : (e.CLAUDE_PLUGIN_OPTION_SHARE_TRANSCRIPTS ?? e.JEEVES_SHARE_TRANSCRIPTS);
  const sharing = {
    shareTranscripts: parseBoolean(share),
    sharingOff: isOff(share),
  };
  return hookSettingsSchema.parse(
    remote
      ? {
          remote,
          ...sharing,
          transcriptProjects: parseCommaList(e.JEEVES_TRANSCRIPT_PROJECTS),
          mcpKey: null,
        }
      : {
          remote,
          ...sharing,
          transcriptProjects:
            (projects === undefined ? undefined : parseOptionList(projects)) ??
            parseCommaList(e.JEEVES_TRANSCRIPT_PROJECTS),
          mcpKey: e.CLAUDE_PLUGIN_OPTION_MCP_KEY ?? null,
        },
  );
};
