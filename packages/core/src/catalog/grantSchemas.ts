/**
 * The authorization server's shared vocabulary (spec 3.19 §6.6, §8.1): the permission levels (`PERMISSIONS`, Decision 141), the resources tokens are issued for (`RESOURCES`, Decision 127), the identity kinds `authStatus.via` reports, a stored grant (`grantSchema`) and the summary `grants` lists. Pure and browser-safe.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

/**
 * The permissions, as levels in order (Decision 141): `write` includes
 * `read`, and `destructive` includes both. They are the `kind` every catalog
 * entry declares (Decision 128).
 */
export const PERMISSIONS = ['read', 'write', 'destructive'] as const;

/** A permission level. */
export const permissionSchema = z
  .enum(PERMISSIONS)
  .describe(
    'Permission level: read (see files), write (also create and change files, including overwriting them) or destructive (also delete and move files).',
  );

/** A permission level. */
export type Permission = z.infer<typeof permissionSchema>;

/**
 * Each level in plain words (spec 3.19 §5.1 point 4, Decision 128), as the
 * consent page and Connected apps name them: what the level adds to the
 * ones before it.
 */
export const PERMISSION_WORDS: Readonly<Record<Permission, string>> = {
  read: 'see files',
  write: 'create and change files, including overwriting them',
  destructive: 'delete and move files',
};

/**
 * Whether a level includes a permission: its own and every level before
 * it.
 *
 * @param level - The level held.
 * @param needed - The permission asked for (an entry's `kind`).
 * @returns Whether `level` includes `needed`.
 */
export const permissionIncludes = (
  level: Permission,
  needed: Permission,
): boolean => PERMISSIONS.indexOf(needed) <= PERMISSIONS.indexOf(level);

/**
 * The resources tokens are issued for, by id, with their path on the public
 * origin (Decision 127). `/mcp` is the first and only one.
 */
export const RESOURCES = {
  /** The MCP endpoint. */
  mcp: '/mcp',
} as const;

/** A resource id. */
export const resourceIdSchema = z
  .enum(Object.keys(RESOURCES) as [keyof typeof RESOURCES])
  .describe('The resource a grant is for (mcp: the /mcp endpoint).');

/** A resource id. */
export type ResourceId = z.infer<typeof resourceIdSchema>;

/** A grant id: 16 random bytes, base64url (22 characters). */
export const grantIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{22}$/)
  .describe('Grant id (22 base64url characters).');

/** A hex SHA-256. */
const sha256Hex = z.string().regex(/^[0-9a-f]{64}$/);

/** An ISO time with milliseconds and `Z`. */
const isoTime = z.iso.datetime();

/**
 * A stored grant (spec §6.6): one insider's permission for one client to
 * reach one resource at one level, with the hashes of its refresh token.
 * It expires `grantIdleDays` after `lastRefreshedAt` (computed, not
 * stored).
 */
export const grantSchema = z.object({
  /** The grant id, also its file name. */
  id: grantIdSchema,
  /** The insider's email (lower case). */
  insider: z.string().min(1),
  /** The client's `client_id`. */
  clientId: z.string().min(1),
  /** The client's name, from its metadata or config. */
  clientName: z.string(),
  /** The resource. */
  resource: resourceIdSchema,
  /** The level the insider chose. */
  permission: permissionSchema,
  /** The refresh token's SHA-256s: current, and previous with when it rotated. */
  refresh: z.object({
    /** The hash of the token the client should present next. */
    current: sha256Hex,
    /**
     * The hash of the token before it, absent until the first refresh.
     * Presented within 30 seconds of the rotation it still works; later it
     * counts as stolen and ends the grant.
     */
    previous: sha256Hex.optional(),
    /** When `previous` was replaced; absent until the first refresh. */
    rotatedAt: isoTime.optional(),
  }),
  /** When consent created it. */
  createdAt: isoTime,
  /** When it was last refreshed (its creation, before any refresh). */
  lastRefreshedAt: isoTime,
});

/** A stored grant. */
export type Grant = z.infer<typeof grantSchema>;

/** One of the calling insider's grants, as `grants` lists it. */
export const grantSummarySchema = z.object({
  /** What `grantRevoke` takes. */
  id: grantIdSchema,
  /** The connected app's OAuth `client_id`. */
  clientId: z.string().describe('The client_id of the connected app.'),
  /** The app's name, as the app or config gives it: not verified. */
  clientName: z.string().describe('Name of the connected app.'),
  /** What the app may reach. */
  resource: resourceIdSchema,
  /**
   * The highest level the insider allowed; each level includes the ones before
   * it.
   */
  permission: permissionSchema,
  /** When the insider allowed the app (ISO). */
  createdAt: z.string().describe('When the app was connected (ISO time).'),
  /**
   * When the app last refreshed its access (ISO); the same as `createdAt` until
   * it first does.
   */
  lastRefreshedAt: z
    .string()
    .describe('When the app last refreshed its access (ISO time).'),
  /**
   * When the grant ends if the app doesn't refresh first (ISO). Every refresh
   * moves it on.
   */
  expiresAt: z
    .string()
    .describe(
      'When the grant expires unless the app refreshes before then (ISO time).',
    ),
});

/** One of the calling insider's grants. */
export type GrantSummary = z.infer<typeof grantSummarySchema>;

/**
 * The credential that identified a caller: a browser session, a machine
 * key, an insider-seed key, an insider's MCP key or a grant's access token.
 */
export const identityKindSchema = z
  .enum(['session', 'machineKey', 'loginSeedKey', 'mcpKey', 'grant'])
  .describe(
    'The credential that identified the caller: session, machineKey, loginSeedKey, mcpKey or grant (an OAuth access token).',
  );

/** The credential that identified a caller. */
export type IdentityKind = z.infer<typeof identityKindSchema>;
