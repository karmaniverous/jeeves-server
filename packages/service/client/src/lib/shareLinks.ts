/**
 * The Link menu's pure parts: the copyable page and raw URLs derived from a
 * server-generated share URL (the auth query, `k`, deep share params and
 * `exp`, carried over unchanged; the raw URL from the SDK's link helper),
 * the expiry a menu setting stands for, and the depth options a share
 * sends. Event links are signed by the server (`eventLink`, #298).
 */

import { toRawUrl } from '@karmaniverous/jeeves-server-sdk';

/** The Link menu's share options. */
export interface ShareSettings {
  /** Expiry (`1h`, `24h`, `7d`, `30d`), or empty for none. */
  expiry: string;
  /** Deep share depth (documents only). */
  depth: number;
  /** Deep share: directories below open too. */
  dirs: boolean;
}

/** Kind of link the Link dropdown copies. */
export type LinkType = 'page' | 'raw' | 'event';

/**
 * Build the absolute URL to copy for a page or raw link from a share URL
 * returned by `/api/share` (relative `/browse/...?k=...` or absolute).
 */
export function deriveShareLink(
  origin: string,
  shareUrl: string,
  type: Exclude<LinkType, 'event'>,
): string {
  const url = new URL(shareUrl, origin);
  return type === 'raw' ? toRawUrl(url.href) : url.toString();
}

/**
 * Which links the Link menu offers for a page: the Event (webhook) link to
 * admins only (#298, Decision 74), the raw link for files.
 *
 * @param isAdmin - Whether the viewer is an admin (`authStatus.isAdmin`).
 * @param isFile - Whether the page shows a file (else a directory).
 * @returns The menu's flags.
 */
export function linkMenuFlags(
  isAdmin: boolean,
  isFile: boolean,
): { showEvent: boolean; showRaw: boolean; isDirectory: boolean } {
  return { showEvent: isAdmin, showRaw: isFile, isDirectory: !isFile };
}

/** Milliseconds per expiry unit. */
const EXPIRY_UNIT_MS: Readonly<Record<string, number>> = {
  h: 3_600_000,
  d: 86_400_000,
  w: 604_800_000,
};

/**
 * The expiry (Unix ms, as a string) a menu setting such as `24h` or `7d`
 * stands for, counted from `now`; `undefined` for none (empty or unknown).
 */
export function expiryFromSetting(
  setting: string,
  now: number = Date.now(),
): string | undefined {
  const match = /^(\d+)([hdw])$/i.exec(setting);
  if (!match) return undefined;
  const unit = EXPIRY_UNIT_MS[match[2].toLowerCase()];
  return String(now + parseInt(match[1], 10) * unit);
}

/**
 * Depth and `dirs` to request for a share. A document share sends its depth
 * (when above zero) and `dirs` (when set). A directory share from the UI
 * sends neither, so it is always a plain tree share; deep directory shares
 * are made through the API or the plugin.
 */
export function shareDepthOptions(
  settings: Pick<ShareSettings, 'depth' | 'dirs'>,
  isDirectory?: boolean,
): { depth?: number; dirs?: true } {
  if (isDirectory) return {};
  return {
    ...(settings.depth > 0 ? { depth: settings.depth } : {}),
    ...(settings.dirs ? { dirs: true as const } : {}),
  };
}
