/**
 * The hooks' settings by surface (Claude plugin spec §4.3): in a cloud session (`CLAUDE_CODE_REMOTE` set) the environment's `JEEVES_*` variables only; elsewhere the plugin option, else the variable; the hooks' own defaults otherwise. Reads the environment it is given; no I/O.
 *
 * @packageDocumentation
 */

/** The environment a hook runs in. */
export type HookEnv = Readonly<Record<string, string | undefined>>;

/** The settings a hook acts on. */
export interface HookSettings {
  /** A cloud session: `CLAUDE_CODE_REMOTE` is set. */
  remote: boolean;
  /** `share_transcripts`; default `false`. */
  shareTranscripts: boolean;
  /** `transcript_projects`: folders or globs; default none. */
  transcriptProjects: string[];
  /** `mcp_key`, locally only; never from a variable. */
  mcpKey: string | null;
}

/** The plugin option's variable for a `userConfig` key. */
const option = (env: HookEnv, key: string): string | undefined => {
  const value = env[`CLAUDE_PLUGIN_OPTION_${key.toUpperCase()}`];
  return value === undefined || value === '' ? undefined : value;
};

/** A variable's value, unset when empty. */
const variable = (env: HookEnv, name: string): string | undefined => {
  const value = env[name];
  return value === undefined || value.trim() === '' ? undefined : value;
};

/**
 * A boolean setting's text.
 *
 * @param value - `true`, `1`, `yes` or `on` (any case) is on.
 * @returns Whether it is on; `false` when unset or anything else.
 */
const parseBoolean = (value: string | undefined): boolean =>
  value !== undefined && /^(true|1|yes|on)$/i.test(value.trim());

/**
 * A `multiple` option: one JSON-array string of strings.
 *
 * @param value - The option's text.
 * @returns Its non-empty entries, or `undefined` when it isn't such an array.
 */
const parseJsonList = (value: string): string[] | undefined => {
  let json: unknown;
  try {
    json = JSON.parse(value);
  } catch {
    return undefined;
  }
  if (!Array.isArray(json) || !json.every((v) => typeof v === 'string'))
    return undefined;
  return json.map((v) => v.trim()).filter(Boolean);
};

/**
 * A comma-separated variable.
 *
 * @param value - The variable's text.
 * @returns Its non-empty entries.
 */
const parseCommaList = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

const SHARE = 'JEEVES_SHARE_TRANSCRIPTS';
const PROJECTS = 'JEEVES_TRANSCRIPT_PROJECTS';

/**
 * The settings, read by surface.
 *
 * @param env - The hook's environment.
 * @returns The settings, defaults applied.
 */
export const readSettings = (env: HookEnv): HookSettings => {
  const remote = variable(env, 'CLAUDE_CODE_REMOTE') !== undefined;
  if (remote)
    return {
      remote,
      shareTranscripts: parseBoolean(variable(env, SHARE)),
      transcriptProjects: parseCommaList(variable(env, PROJECTS)),
      mcpKey: null,
    };
  const projects = option(env, 'transcript_projects');
  return {
    remote,
    shareTranscripts: parseBoolean(
      option(env, 'share_transcripts') ?? variable(env, SHARE),
    ),
    transcriptProjects:
      (projects === undefined ? undefined : parseJsonList(projects)) ??
      parseCommaList(variable(env, PROJECTS)),
    mcpKey: option(env, 'mcp_key') ?? null,
  };
};
