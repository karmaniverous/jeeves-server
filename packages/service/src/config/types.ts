/**
 * Runtime and internal types for Jeeves Server.
 * Config types are derived from Zod schema in schema.ts.
 */

import type { DeprecatedSetting } from './deprecatedSettings.js';
import type {
  AuthMode,
  JeevesConfig,
  LoggingConfig,
  ScopeEntry,
} from './schema.js';

// Re-export config types from schema
export type { AuthMode, JeevesConfig, LoggingConfig };

/**
 * Scopes as resolved from the config: named scopes looked up, always in
 * \{ allow, deny \} form, entries with their levels. null = unrestricted
 * access. Nothing decides by these: `auth/scopeLevels.ts` gives the
 * {@link NormalizedScopes} of one level.
 */
export interface ResolvedScopes {
  allow: ScopeEntry[];
  deny: ScopeEntry[];
  /** The insider's or key's own `allow`: wins over a named scope's `deny`. */
  explicitAllow: ScopeEntry[];
  /** The insider's or key's own `deny`: wins over everything. */
  explicitDeny: ScopeEntry[];
}

/**
 * The scopes that hold for one level, as path patterns.
 *
 * Explicit overrides take precedence over named scope patterns:
 * 1. If explicitDeny matches → DENIED (overrides named allow)
 * 2. If explicitAllow matches → ALLOWED (overrides named deny)
 * 3. Otherwise: normal allow AND NOT deny evaluation
 */
export interface NormalizedScopes {
  allow: string[];
  deny: string[];
  /** Explicit allow patterns from the insider/key entry — override named scope denies. */
  explicitAllow: string[];
  /** Explicit deny patterns from the insider/key entry — override named scope allows. */
  explicitDeny: string[];
}

/**
 * Resolved key seed with normalized scopes
 */
export interface ResolvedKey {
  name: string;
  seed: string;
  scopes: ResolvedScopes | null;
}

/**
 * Resolved insider with normalized scopes
 */
export interface ResolvedInsider {
  email: string;
  seed: string;
  scopes: ResolvedScopes | null;
  keyCreatedAt: string | null;
  /** MCP seed (Decision 33); present only when the insider has one. */
  mcpSeed?: string;
  /** ISO time the MCP seed was created; present only when set. */
  mcpKeyCreatedAt?: string;
  /** ISO time before which this insider's cookies are refused; only when set. */
  sessionsValidFrom?: string;
}

/**
 * Combined runtime configuration (post-resolution)
 */
export interface RuntimeConfig {
  port: number;
  eventTimeoutMs: number;
  eventLogPurgeMs: number;
  maxZipSizeMb: number;
  chromePath: string;
  roots?: Record<string, string>;
  plantuml: {
    jarPath?: string;
    javaPath?: string;
    servers: string[];
  };
  diagramCachePath?: string;
  exportCachePath?: string;
  /** Named PDF print styles (#316). */
  printStyles?: JeevesConfig['printStyles'];
  outsiderPolicy: ResolvedScopes | null;
  events: JeevesConfig['events'];
  authModes: AuthMode[];
  resolvedKeys: ResolvedKey[];
  resolvedInsiders: ResolvedInsider[];
  googleAuth: { clientId: string; clientSecret: string } | null;
  /** Who to ask for access, shown on the Google sign-in rejection page (#304). */
  accessContact?: string;
  sessionSecret: string | null;
  internalInsiderKey: string | null;
  /** OAuth2 credential management, as the config schema reads it. */
  oauth: NonNullable<JeevesConfig['oauth']> | null;
  /** Logging configuration (not hot-reloadable). */
  logging?: LoggingConfig;
  /** Shortlink slug → redirect target map. */
  go: Record<string, string>;
  /** Resolved branding configuration */
  branding?: {
    name: string;
    emoji: string;
    theme?: {
      light?: Record<string, string>;
      dark?: Record<string, string>;
    };
    emailTemplate?: string;
  };
  /** Email auth configuration (null if not configured) */
  emailAuth?: {
    smtpUrl: string;
    fromAddress: string;
  } | null;
  configPath: string;
  eventQueuePath: string;
  eventQueueCursorPath: string;
  eventLogPath: string;
  /** Public base URL for shareable links (e.g. https://jeeves.johngalt.id). */
  publicUrl?: string;
  /** Bearer key for jeeves-watcher (its `api.apiKey`), when it requires one. */
  watcherApiKey?: string;
  /**
   * Use forwarding/Host headers for the public origin when `publicUrl` is
   * unset (see `getPublicOrigin`).
   */
  trustProxyHeaders: boolean;
  /** Maximum concurrent event queue entries. */
  eventQueueConcurrency: number;
  /**
   * `auth.sessionsValidFrom`: every session cookie issued before this ISO
   * time is refused (Decision 36); present only when set.
   */
  sessionsValidFrom?: string;
  /**
   * MCP limits and the browser origins `/mcp` accepts (Decision 149).
   */
  mcp: JeevesConfig['mcp'];
  /**
   * The deprecated settings the config file still holds, ignored (Decision
   * 215); present only when it holds one.
   */
  deprecatedSettings?: DeprecatedSetting[];
  /**
   * The authorization server block as the schema parsed it (spec 3.19 §7);
   * present only when set, so a config without it answers `GET /config` as
   * before. Off unless `enabled` (`services/authorizationServer/settings.ts`).
   */
  authorizationServer?: NonNullable<JeevesConfig['authorizationServer']>;
  /** File operation limits; `copyMaxMb` defaults to `maxZipSizeMb`. */
  files: Required<JeevesConfig['files']>;
  /** Diagram render limits. */
  diagrams: JeevesConfig['diagrams'];
  /** Folder listing settings. */
  browse: JeevesConfig['browse'];
  /**
   * Raw file settings (`raw.trustedPaths`, Decision 187); present only when
   * set, so a config without it answers `GET /config` as before.
   */
  raw?: NonNullable<JeevesConfig['raw']>;
  /**
   * The Claude plugin block (spec 3.20 Design 2); present only when set, so
   * a config without it answers `GET /config` as before.
   */
  claude?: NonNullable<JeevesConfig['claude']>;
  /**
   * Consumer slices as written (Decision 83); each slice's `key` is also in
   * {@link RuntimeConfig.resolvedKeys}. Present only when set.
   */
  consumers?: JeevesConfig['consumers'];
}

/**
 * Access mode for authenticated requests
 */
export type AccessMode = 'insider' | 'outsider';

/**
 * Key verification result
 */
export interface KeyVerificationResult {
  valid: boolean;
  mode: AccessMode | null;
  keyName: string | null;
  seed: string | null;
  /** For directory outsider links, the ancestor path the key matched against */
  matchedPath: string | null;
  /** Scopes of the matched key or issuing insider (null = unrestricted) */
  scopes: ResolvedScopes | null;
}

/**
 * Queue entry for event processing
 */
export interface QueueEntry {
  ts: string;
  event: string;
  cmd: string;
  body: Record<string, unknown>;
  timeoutMs: number;
  /** An insider route's entry (Decision 175): a failed command is retried. */
  insiders?: true;
  /** The insider who sent it, for the event log (insider routes only). */
  insider?: string;
  /** A Claude transcript's session, whose setting is read again before it is filed. */
  transcript?: QueuedTranscript;
}

/** Whose transcript a queue entry holds, and of which session. */
export interface QueuedTranscript {
  /** The person it is filed under. */
  insider: string;
  /** The session's id. */
  session: string;
  /** Its project, where the sender's pass names one. */
  project?: string;
}

/** An operation or incident entry of the event log (3.17), from core's schema. */
export type { OperationLogEntry } from '@karmaniverous/jeeves-server-core';

/**
 * Event log entry
 */
export interface EventLogEntry {
  ts: string;
  event: string | null;
  matched: boolean;
  /** Exit code; null when the command was killed by a signal. */
  exitCode?: number | null;
  durationMs?: number;
  /** True when the command timed out (it and its process tree were killed). */
  timedOut?: boolean;
  /** The insider who sent it, on an insider route's entry (never its body). */
  insider?: string;
  /** The retry this run was, on an insider route (1 to 3; Decision 175). */
  attempt?: number;
  /** True when the last retry failed too: the event is given up. */
  failed?: true;
  /** Unmatched body as JSON, capped at {@link MAX_STORED_BODY_BYTES}. */
  bodyPreview?: string;
  /** True when `bodyPreview` was cut at the cap. */
  truncated?: boolean;
  /** UTF-8 byte length of the full body JSON, when truncated. */
  originalBytes?: number;
}

/**
 * Name of the machine key the server signs its own requests with (export
 * rendering, share links). It never counts as an admin identity.
 */
export const INTERNAL_KEY_NAME = '_internal';

/** Cap on a stored unmatched event body (256 KiB of UTF-8 JSON). */
export const MAX_STORED_BODY_BYTES = 256 * 1024;
