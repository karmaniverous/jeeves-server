/**
 * The authorization server's consent page (spec 3.19 §5.1 point 4; Decisions 128, 141): on the shared page shell, it names the client (with the host of its `client_id`, or "configured on this server" for a static client, Decision 163, and the host its answer goes to), the resource, the signed-in insider, and one choice of level no higher than the client asked for, each in plain words, `write` chosen by default (or the highest level offered, when that is lower). Allow and Deny post back the request id. An insider with no scopes is told, beside the levels, that even a read-only app can read the server's secrets (Decision 222). A client whose answer goes to this computer (a loopback host) gets a warning, as the MCP authorization spec recommends: any local program can claim to be it. The route serves it with the frame-deny headers. Pure.
 *
 * @packageDocumentation
 */

import {
  type Permission,
  PERMISSION_WORDS,
  PERMISSIONS,
} from '@karmaniverous/jeeves-server-core';

import { isLoopbackRedirect } from '../services/authorizationServer/protocol/index.js';
import { RENDER_STATE } from '../util/renderState.js';
import { escapeHtml, renderPageShell } from './pageShell.js';

/** Page-specific CSS. */
const CONSENT_CSS = `  .muted { font-size: 0.95rem; color: #666; line-height: 1.5; margin-bottom: 1rem; }
  .levels { text-align: left; margin: 1rem 0; border: 0; }
  .levels label { display: block; margin: 0.5rem 0; line-height: 1.4; }
  .warning { font-size: 0.9rem; color: #8a5a00; margin-bottom: 1rem; }
  .actions { display: flex; gap: 0.75rem; justify-content: center; }
  .btn-secondary { background: #e5e5e5; color: #1a1a1a; }
  .dark .muted { color: #999; }
  .dark .warning { color: #e0b060; }
  .dark .btn-secondary { background: #3a3a3a; color: #e0e0e0; }`;

/** What the consent page shows. */
export interface ConsentPageInput {
  /** The pending request's id, posted back. */
  requestId: string;
  /** The client's name. */
  clientName: string;
  /** The host of its `client_id` (Decision 163); absent for a static client. */
  clientHost?: string;
  /** The redirect URI its answer goes to. */
  redirectUri: string;
  /** The resource's URL. */
  resourceUrl: string;
  /** The signed-in insider. */
  insider: string;
  /** Whether the insider has no scopes, so the app may see every file. */
  unscoped: boolean;
  /** The highest level the client asked for. */
  maxPermission: Permission;
  /** The instance's branding. */
  branding?: { name: string; emoji: string };
}

/**
 * The levels offered: every level up to the one asked for.
 *
 * @param max - The highest level asked for.
 * @returns The levels, lowest first.
 */
export const levelsUpTo = (max: Permission): Permission[] =>
  PERMISSIONS.slice(0, PERMISSIONS.indexOf(max) + 1);

/**
 * The level chosen by default: `write`, or the highest offered when lower.
 *
 * @param max - The highest level asked for.
 * @returns The level.
 */
export const defaultLevel = (max: Permission): Permission =>
  max === 'read' ? 'read' : 'write';

/**
 * Render the consent page.
 *
 * @param input - What it shows.
 * @returns The HTML.
 */
export function renderConsentPage(input: ConsentPageInput): string {
  const host = new URL(input.redirectUri).host;
  const loopback = isLoopbackRedirect(input.redirectUri);
  // The name is self-asserted; the client_id's host is not (Decision 163).
  const from =
    input.clientHost === undefined
      ? 'configured on this server'
      : `from <code>${escapeHtml(input.clientHost)}</code>`;
  const chosen = defaultLevel(input.maxPermission);
  const levels = levelsUpTo(input.maxPermission)
    .map(
      (level) =>
        `<label><input type="radio" name="permission" value="${level}"${level === chosen ? ' checked' : ''}> <strong>${level}</strong>: ${escapeHtml(PERMISSION_WORDS[level])}</label>`,
    )
    .join('\n');
  const warning = loopback
    ? `<p class="warning">This app runs on a computer: it gets the answer at ${escapeHtml(host)}. Allow it only if you started it yourself.</p>`
    : '';
  const secrets = input.unscoped
    ? '<p class="warning">You can see every file here, so even a read-only app can read this server\'s secrets, which are enough to get full access.</p>\n'
    : '';
  const bodyContent = `<h2>Connect ${escapeHtml(input.clientName)}?</h2>
<p class="muted"><strong>${escapeHtml(input.clientName)}</strong> (${from}, answer sent to <code>${escapeHtml(host)}</code>) asks to use <code>${escapeHtml(input.resourceUrl)}</code> as <strong>${escapeHtml(input.insider)}</strong>, within the folders you may see.</p>
${warning}<form method="post" action="/oauth2/authorize/continue">
<input type="hidden" name="request" value="${escapeHtml(input.requestId)}">
<fieldset class="levels"><legend>It may:</legend>
${levels}
</fieldset>
${secrets}<div class="actions">
<button type="submit" name="decision" value="allow" class="btn-primary">Allow</button>
<button type="submit" name="decision" value="deny" class="btn-primary btn-secondary">Deny</button>
</div>
</form>`;
  return renderPageShell({
    titleSuffix: 'Connect an app',
    brandName: input.branding?.name,
    brandEmoji: input.branding?.emoji,
    extraCss: CONSENT_CSS,
    bodyContent,
    renderState: RENDER_STATE.authRequired,
  });
}
