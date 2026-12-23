/**
 * Config schemas for optional features: logging, OAuth credential
 * management, branding and raw file trust (`raw.trustedPaths`).
 *
 * @packageDocumentation
 */

import { z } from 'zod';

/** Logging configuration. Not hot-reloadable — changes require service restart. */
export const loggingConfigSchema = z.object({
  /** Log level. */
  level: z
    .string()
    .optional()
    .describe('Logging level (trace, debug, info, warn, error, fatal).'),
  /** Log file path. */
  file: z
    .string()
    .optional()
    .describe('Path to log file (logs to stdout if omitted).'),
});

/** Inferred logging config type. */
export type LoggingConfig = z.infer<typeof loggingConfigSchema>;

/** OAuth provider configuration */
export const oauthProviderSchema = z.object({
  /** The provider's authorization endpoint, where the user is sent to agree. */
  authUrl: z.string().pipe(z.url()),
  /**
   * The provider's token endpoint, which the server calls to get and refresh
   * tokens.
   */
  tokenUrl: z.string().pipe(z.url()),
  /**
   * Whether to add a PKCE challenge. Off by default: turn it on where the
   * provider supports it.
   */
  pkce: z.boolean().default(false),
  /** The scopes asked for when `oauthStart` names none. */
  defaultScopes: z.array(z.string()).default([]),
  /**
   * Lifetime (seconds) of an access token whose token response has no
   * `expires_in` (Salesforce): the token counts as expired that long after
   * it was obtained, so `oauthToken` refreshes it. Without it, such a token
   * never expires (#275).
   */
  defaultExpiresIn: z.number().int().positive().optional(),
});

/** OAuth configuration */
export const oauthSchema = z.object({
  /**
   * The folder credentials are stored in, one file per provider and account.
   * Its files hold live tokens.
   */
  credentialDir: z.string(),
  /** Known providers by name, so `oauthStart` can leave their endpoints out. */
  providers: z.record(z.string(), oauthProviderSchema).default({}),
});

/** Theme overrides for light and dark modes */
export const themeOverridesSchema = z.record(z.string(), z.string());

/** Instance branding configuration */
export const brandingSchema = z.object({
  /** Instance display name (used in page title, navbar, emails) */
  name: z.string().default('Jeeves Server'),
  /** Instance emoji (used as home icon in navbar) */
  emoji: z.string().default('🎩'),
  /** CSS variable overrides grouped by theme mode */
  theme: z
    .object({
      /**
       * CSS custom properties, named without the leading `--` (such as
       * `primary`), and their values. Set on `:root`.
       */
      light: themeOverridesSchema.optional(),
      /**
       * CSS custom properties, named without the leading `--` (such as
       * `primary`), and their values. Set on `.dark`.
       */
      dark: themeOverridesSchema.optional(),
    })
    .optional(),
  /** Handlebars template for magic link emails. Supports \{\{magicLink\}\}, \{\{branding.name\}\}, \{\{branding.emoji\}\} */
  emailTemplate: z.string().optional(),
});

/**
 * Raw file settings (Decision 187): `trustedPaths` lists the browse paths
 * whose active-type `raw` replies (HTML, XHTML, SVG, XML) are served without
 * `Content-Security-Policy: sandbox`, so a static app served from the corpus
 * runs. Listing a path trusts whoever can write there to publish script on
 * the server's origin.
 */
export const rawConfigSchema = z.object({
  /** Browse path globs. None by default, so every active file is sandboxed. */
  trustedPaths: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .refine((glob) => !glob.startsWith('!'), {
          error:
            'A trusted path cannot be an exclusion (!): list only the paths to trust',
        }),
    )
    .default([])
    .describe(
      'Picomatch globs on browse paths (as scopes are written, e.g. "/j/apps/**"), matched case-insensitively as scopes are; exclusions (!) are refused. Active-type raw replies under them are not sandboxed. Whoever can write under a listed path, or a case variant of it, can publish script on the server\'s origin. Default: none.',
    ),
});

/** Inferred raw config type. */
export type RawConfig = z.infer<typeof rawConfigSchema>;
