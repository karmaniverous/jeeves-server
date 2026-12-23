/**
 * API request/response types shared by the service and its clients.
 *
 * @packageDocumentation
 */

import type { z } from 'zod';

import type { authStatusResponseSchema } from './catalog/utilitySchemas.js';

/** POST /api/share request body. */
export interface ShareRequest {
  /** The browse path to share, `/<root>/<path>`. */
  path: string;
  /**
   * When the link expires, as Unix milliseconds in a string. Left out, it never
   * does.
   */
  expiry?: string;
  /**
   * How many links deep the recipient may go from the shared page. Left out or
   * 0, with no `dirs`, a plain share: the path, and everything below it when it
   * is a directory.
   */
  depth?: number;
  /** Whether a followed link may lead to a directory. Off when left out. */
  dirs?: boolean;
}

/** POST /api/share response. */
export interface ShareResponse {
  /** The link, relative to the server: put the public origin in front. */
  url: string;
  /** The path that was shared. */
  path: string;
  /** The expiry as sent, or null for a link that doesn't expire. */
  exp: string | null;
  /**
   * The depth asked for, 0 when it was left out. 0 with no `dirs` is a plain
   * share (see the request's `depth`).
   */
  depth?: number;
  /** The `dirs` option signed into the link. */
  dirs?: boolean;
  /**
   * Whether the shared path is an existing directory. Sent by servers from
   * 3.15.0; absent from older servers.
   */
  isDirectory?: boolean;
}

/** POST /api/util/share-for request body. */
export interface ShareForRequest {
  /** The browse path to share, `/<root>/<path>`. */
  path: string;
  /**
   * Everyone the link is for. A name that isn't an insider's email counts as an
   * outsider.
   */
  insiders: string[];
  /**
   * How many links deep an outsider may go from the shared page. Not used for
   * an insider link.
   */
  depth?: number;
  /**
   * Whether a link an outsider follows may lead to a directory. Not used for an
   * insider link.
   */
  dirs?: boolean;
  /**
   * `false` signs an outsider link even where the policy denies it, with a
   * `warning`. Anything else enforces the policy.
   */
  enforceOutsiderPolicy?: boolean;
}

/** POST /api/util/share-for response. */
export interface ShareForResponse {
  /**
   * The link to send, or null when none was made. Absolute when the server
   * knows its public origin, else relative.
   */
  url: string | null;
  /**
   * What was made: a link insiders sign in to, or a share link for outsiders.
   * `blocked` and `policy-denied` made none.
   */
  type: 'insider' | 'outsider-share' | 'blocked' | 'policy-denied';
  /** Why there is no link; absent when there is one. */
  reason?: string;
  /**
   * With `type: 'blocked'`, the insiders who can't see the path. Empty when it
   * is the sharer who can't.
   */
  blocked?: string[];
  /**
   * Present when the outsider policy would have denied the link but was waived.
   */
  warning?: string;
}

/** POST /api/oauth/start request body. */
export interface OAuthStartRequest {
  /**
   * The credential's provider. A configured one supplies the endpoints and
   * defaults.
   */
  provider: string;
  /** Names the credential, so one provider can hold several. */
  account: string;
  /** The OAuth client's id, from the provider. */
  clientId: string;
  /**
   * That client's secret. The server stores it with the credential to refresh
   * tokens.
   */
  clientSecret: string;
  /** The scopes to ask for. Left out, the configured provider's defaults. */
  scopes?: string[];
  /**
   * The origin the provider sends the user back to. Left out, the server's
   * public one.
   */
  origin?: string;
}

/** POST /api/oauth/start response. */
export interface OAuthStartResponse {
  /** The page to open in a browser, where the user agrees. */
  authUrl?: string;
}

/** GET /api/link-info response. */
export interface LinkInfoResponse {
  /** Whether anything is at the path. When false, no other field is sent. */
  exists: boolean;
  /** Whether the path is a directory. */
  isDirectory?: boolean;
  /** The page that shows it, relative to the server. */
  pageUrl?: string;
  /** The file's own bytes, relative to the server; null for a directory. */
  rawUrl?: string | null;
  /**
   * The exports this host can make of it for this caller; empty when there are
   * none.
   */
  exportLinks?: ExportLink[];
}

/** Export link entry in link-info response. */
export interface ExportLink {
  /** The file type: `pdf`, `docx`, `zip`, `tar`, `svg`, `png` or `eps`. */
  format: string;
  /** Where to fetch it, relative to the server. */
  url: string;
}

/** GET /api/export-cache DELETE response. */
export interface ExportCacheClearResponse {
  /** How many cached files were removed. */
  cleared: {
    /** PDF and DOCX exports of the path. */
    exports: number;
    /** Diagrams rendered from the path, or from the document at it. */
    diagrams: number;
  };
}

/** File mutation action types. */
export type FileMutationAction =
  | 'edit-block'
  | 'delete-block'
  | 'insert-block'
  | 'edit-cell'
  | 'toggle-checkbox';

/** POST /api/rotate-key response. */
export interface RotateKeyResponse {
  /** Always true: a failure is an error status. */
  ok: boolean;
  /** When the new key was made (ISO). */
  keyCreatedAt: string;
  /** What stopped working: the insider key and the insider's outsider links. */
  invalidates: ('insiderKey' | 'outsiderLinks')[];
}

/** GET /api/auth/status response, from its catalog schema. */
export type AuthStatusResponse = z.output<typeof authStatusResponseSchema>;

/** GET /api/drives response entry. */
export interface DriveEntry {
  /**
   * The root's id: the first segment of every browse path below it. A drive
   * letter only on Windows.
   */
  letter: string;
  /** What to call the root on screen. */
  label: string;
}
