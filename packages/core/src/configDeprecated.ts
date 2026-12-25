/**
 * Deprecated config properties: which are stripped with a warning before
 * validation, and why each is ignored. Pure data.
 *
 * @packageDocumentation
 */

/**
 * Deprecated config properties, stripped with a warning before validation:
 * the companion-service settings of v3.6.0 (now resolved via core services),
 * `mermaidCliPath` (Mermaid is bundled) and `mcp.scopes` (3.22, Decision
 * 215). A property inside a block is spelt as its dotted path.
 */
export const DEPRECATED_CONFIG_PROPS = [
  'host',
  'runnerUrl',
  'watcherUrl',
  'metaUrl',
  'mermaidCliPath',
  'mcp.scopes',
] as const;

/** Why a deprecated companion-service property is ignored. */
const SERVICE_URL_REASON =
  'Companion service URLs are now resolved via core config ' +
  '({configRoot}/jeeves-core/config.json services.{name}.url). ' +
  'Bind address is resolved via getBindAddress().';

/** Why each {@link DEPRECATED_CONFIG_PROPS} entry is ignored, for its warning. */
export const DEPRECATED_CONFIG_REASONS: Readonly<
  Record<(typeof DEPRECATED_CONFIG_PROPS)[number], string>
> = {
  host: SERVICE_URL_REASON,
  runnerUrl: SERVICE_URL_REASON,
  watcherUrl: SERVICE_URL_REASON,
  metaUrl: SERVICE_URL_REASON,
  mermaidCliPath: 'Mermaid is bundled with the server.',
  'mcp.scopes':
    'It no longer limits what MCP reaches: an MCP key or a connected app reaches ' +
    "what its insider's own scopes allow.",
};
