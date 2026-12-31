import { SERVER_PORT } from '@karmaniverous/jeeves';
import { z } from 'zod';

import { authorizationServerSchema } from './configAuthorizationServer.js';
import type { authModeSchema } from './configAuthSchema.js';
import {
  authSchema,
  eventConfigSchema,
  insiderEntrySchema,
  keyEntrySchema,
  scopesObjectSchema,
  scopesSchema,
} from './configAuthSchema.js';
import { claudeConfigSchema } from './configClaude.js';
import { consumersSchema } from './configConsumers.js';
import {
  brandingSchema,
  loggingConfigSchema,
  oauthSchema,
  rawConfigSchema,
} from './configFeatureSchemas.js';
import {
  browseConfigSchema,
  diagramsConfigSchema,
  filesConfigSchema,
  mcpConfigSchema,
} from './configLimitsSchemas.js';
import { absolutePathSchema, printStylesSchema } from './configPrintStyles.js';
import { refineJeevesConfig } from './configRefine.js';

export {
  authModeSchema,
  authSchema,
  emailAuthSchema,
  eventConfigSchema,
  googleAuthSchema,
  insiderEntrySchema,
  isScopeName,
  keyEntrySchema,
  type ScopeEntry,
  scopeEntrySchema,
  scopesObjectSchema,
  scopesSchema,
} from './configAuthSchema.js';
export type { LoggingConfig, RawConfig } from './configFeatureSchemas.js';
export {
  brandingSchema,
  loggingConfigSchema,
  oauthProviderSchema,
  oauthSchema,
  rawConfigSchema,
  themeOverridesSchema,
} from './configFeatureSchemas.js';

/** Top-level Jeeves Server configuration, before the cross-field checks. */
const jeevesConfigObjectSchema = z.object({
  /** The port the server listens on. */
  port: z.number().int().positive().default(SERVER_PORT),
  /**
   * The Chrome or Chromium executable that makes PDF and DOCX exports and
   * Mermaid diagrams. Without a working one, those fail and the rest runs.
   */
  chromePath: z.string().min(1),
  /** How people sign in. */
  auth: authSchema,
  /** Named scope definitions, referenced by insiders/keys/outsiderPolicy */
  scopes: z.record(z.string(), scopesObjectSchema).default({}),
  /** The people who may sign in, by email. Empty by default. */
  insiders: z.record(z.email(), insiderEntrySchema).default({}),
  /**
   * Machine keys by name. `_internal` and `_plugin` are reserved, and must have
   * no scopes.
   */
  keys: z.record(z.string(), keyEntrySchema).default({}),
  /**
   * Events by name, tried in this order: the first whose schema accepts a body
   * takes it. A webhook's body is tried only on routes without `insiders`, an
   * insider's only on routes with it.
   */
  events: z.record(z.string(), eventConfigSchema).default({}),
  /**
   * Milliseconds an event's command may run when the event sets no `timeoutMs`
   * of its own.
   */
  eventTimeoutMs: z.number().positive().default(30_000),
  /**
   * Milliseconds an event log entry is kept: 30 days by default. Old entries go
   * when something new is logged.
   */
  eventLogPurgeMs: z.number().positive().default(2_592_000_000),
  /** Maximum directory size in MB for ZIP export. Directories exceeding this are refused. */
  maxZipSizeMb: z.number().positive().default(100),
  /**
   * Filesystem roots for the file browser (Linux only).
   * Map of id → filesystem path. On Windows this is ignored (drives are auto-discovered).
   * Example: \{ home: '/home/user', projects: '/opt/projects' \}
   * Default: \{ root: '/' \}
   */
  roots: z.record(z.string(), z.string()).optional(),
  /**
   * PlantUML rendering configuration.
   * - jarPath: local PlantUML jar (requires Java). Tried first — supports !include.
   *   PDF needs a jar that writes PDF: PlantUML 1.2026.4 or later (the bundled
   *   jar is 1.2026.10), or an older plantuml-pdf-<version>.jar build (#328).
   * - servers: fallback PlantUML server URLs, tried in order.
   *   The public community server (https://www.plantuml.com/plantuml) is always
   *   appended as the last resort unless explicitly listed.
   * If omitted entirely, the bundled jar is used when it is there, then the
   * community server.
   */
  plantuml: z
    .object({
      /**
       * A PlantUML jar to render with. Left out, the copy in the package's
       * `vendor` folder is used if it is there.
       */
      jarPath: z.string().optional(),
      /**
       * The Java executable that runs the jar. Left out, `java` from the
       * `PATH`.
       */
      javaPath: z.string().optional(),
      /**
       * Servers tried in order when the jar can't render. They are sent the
       * diagram's source.
       */
      servers: z.array(z.url()).optional(),
    })
    .optional(),
  /**
   * Directory for cached rendered diagrams, each file named by its cache key.
   * Defaults to `.diagram-cache` in the server working directory.
   */
  diagramCachePath: z.string().optional(),
  /**
   * Directory for cached PDF/DOCX exports. Defaults to `.export-cache` in
   * the server working directory. Read at startup.
   */
  exportCachePath: z.string().optional(),
  /**
   * Named PDF print styles (#316): absolute paths to a stylesheet and
   * optional header/footer templates and assets directory, read on use.
   */
  printStyles: printStylesSchema.optional(),
  /**
   * Global outsider policy — constrains which paths are eligible for outsider sharing.
   * Uses the same allow/deny model as insider scopes.
   * If omitted, all paths are shareable with outsiders.
   */
  outsiderPolicy: scopesSchema.optional(),
  /**
   * Logging configuration.
   * Not hot-reloadable — changes require a service restart.
   */
  logging: loggingConfigSchema.optional(),
  /** OAuth2 credential management configuration */
  oauth: oauthSchema.optional(),
  /**
   * Shortlink redirects. Keys are slug identifiers (`[a-zA-Z0-9_-]+`),
   * values are redirect targets — either relative paths (e.g. `/browse/...`)
   * or absolute URLs (e.g. `https://example.com`).
   *
   * Accessible at `GET /go/:slug` without authentication.
   */
  go: z
    .record(
      z.string().regex(/^[a-zA-Z0-9_-]+$/),
      z
        .string()
        .min(1)
        .refine((v) => v.startsWith('/') || /^[a-z]+:\/\//i.test(v), {
          error:
            'Target must be a relative path starting with / or an absolute URL',
        }),
    )
    .default({}),
  /** Instance branding (name, emoji, theme overrides, email template) */
  branding: brandingSchema.optional(),
  /** Absolute path to the durable event queue JSONL file. Cursor file is derived as eventQueue + '.cursor'. */
  eventQueue: absolutePathSchema('eventQueue').optional(),
  /** Maximum number of event queue entries processed concurrently. Defaults to 3. */
  eventQueueConcurrency: z.number().int().positive().default(3),
  /**
   * Public base URL (e.g. https://jeeves.johngalt.id): the server's public
   * origin. Magic links, OAuth redirect URIs, absolute `shareFor` links,
   * the session cookie's `Secure` flag and `resolvePath`'s `publicUrl`
   * use it; other responses carry relative URLs. Required for Google,
   * email or OAuth sign-in unless `trustProxyHeaders` is set.
   */
  publicUrl: z.url().optional(),
  /**
   * Trust `X-Forwarded-Proto` / `X-Forwarded-Host` / `Host` to build the
   * public origin when `publicUrl` is unset. Enable only behind a proxy
   * that sets or strips these headers itself. Default: false.
   */
  trustProxyHeaders: z.boolean().default(false),
  /**
   * The key jeeves-watcher requires (its `api.apiKey`), sent as a bearer
   * token on render, search and facets calls. Omit when the watcher
   * requires none. Redacted by `GET /config`.
   */
  watcherApiKey: z.string().min(1).optional(),
  /**
   * The authorization server (incoming OAuth, spec 3.19 §7): off unless
   * `enabled`, which needs `grantDir`, `publicUrl` as an origin and
   * `auth.sessionSecret` (Decision 135).
   */
  authorizationServer: authorizationServerSchema.optional(),
  /** MCP limits and `mcp.allowedOrigins`, Decisions 63 and 149. */
  mcp: mcpConfigSchema.prefault({}),
  /** File operation limits: base64 create, upload, copy, download links. */
  files: filesConfigSchema.prefault({}),
  /** Diagram render limits (`diagrams.render`). */
  diagrams: diagramsConfigSchema.prefault({}),
  /** Folder listing settings. */
  browse: browseConfigSchema.prefault({}),
  /**
   * Raw file settings: `raw.trustedPaths`, the paths whose active content
   * is served unsandboxed (Decision 187). Optional, so a config without it
   * answers `GET /config` as before.
   */
  raw: rawConfigSchema.optional(),
  /**
   * The Claude plugin this instance generates and serves (spec 3.20 Design
   * 2): optional, so a config without it answers `GET /config` as before.
   */
  claude: claudeConfigSchema.optional(),
  /**
   * Consumer plugins' slices, written by `jeeves install` (Decision 83). A
   * slice's string `key` is an unscoped machine key named by the consumer
   * id (Decision 85); every other field is stored as written, and the
   * fields its `$secrets` names are redacted by `GET /config`.
   */
  consumers: consumersSchema.optional(),
});

/** Top-level Jeeves Server configuration, cross-field checks included. */
export const jeevesConfigSchema =
  jeevesConfigObjectSchema.superRefine(refineJeevesConfig);

/** The config as parsed, before the cross-field checks. */
export type JeevesConfigObject = z.infer<typeof jeevesConfigObjectSchema>;

/** Inferred config type */
export type JeevesConfig = z.infer<typeof jeevesConfigSchema>;

/** Auth mode type */
export type AuthMode = z.infer<typeof authModeSchema>;

/** Inferred branding type */
export type Branding = z.infer<typeof brandingSchema>;

/** Default branding values. Single source of truth for all fallbacks. */
export const DEFAULT_BRANDING = {
  /** Shown in the page title, the navigation bar and emails. */
  name: 'Jeeves Server',
  /** Used as the home icon. */
  emoji: '🎩',
} as const;
