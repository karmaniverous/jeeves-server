/**
 * OAuth2 callback route (unauthenticated, top-level).
 *
 * GET /oauth/callback — Browser redirect target from OAuth providers.
 */

import fsp from 'node:fs/promises';

import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';

import { escapeHtml } from '../auth/pageShell.js';
import { getConfig } from '../config/index.js';
import { DEFAULT_BRANDING } from '../config/schema.js';
import {
  type CredentialFile,
  tokenFields,
  writeCredential,
} from '../services/oauthCredentialStore.js';
import { consumePending, credentialPath } from '../services/oauthState.js';
import { withFileLock } from '../util/lockManager.js';

/**
 * The callback page, every part escaped: the title carries the configured
 * server name, and the message can carry the provider's
 * `error_description` or a token endpoint's reply (#294).
 */
function renderPage(title: string, heading: string, message: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>
<body style="font-family:system-ui,sans-serif;max-width:600px;margin:60px auto;padding:0 20px;">
<h1>${escapeHtml(heading)}</h1>
<p>${escapeHtml(message)}</p>
</body>
</html>`;
}

/** One callback parameter: the first value when it is repeated. */
const callbackParam = z.preprocess(
  (value) => (Array.isArray(value) ? (value[0] as unknown) : value),
  z.string().optional(),
);

/** The callback's query: each parameter a string, whatever the provider sends. */
const callbackQuerySchema = z.object({
  code: callbackParam,
  state: callbackParam,
  error: callbackParam,
  error_description: callbackParam,
});

export const oauthRoute: FastifyPluginAsync = (fastify) => {
  fastify.get('/oauth/callback', async (rawRequest, reply) => {
    const parsed = callbackQuerySchema.safeParse(rawRequest.query);
    const request = { query: parsed.success ? parsed.data : {} };
    const config = getConfig();
    const serverName = config.branding?.name ?? DEFAULT_BRANDING.name;

    if (!config.oauth) {
      void reply.type('text/html').code(501);
      return renderPage(
        `${serverName} — OAuth Error`,
        'OAuth Error',
        'OAuth not configured.',
      );
    }

    // Error from provider
    if (request.query.error) {
      const desc = request.query.error_description ?? request.query.error;
      void reply.type('text/html').code(400);
      return renderPage(
        `${serverName} — Authorization Error`,
        'Authorization Error',
        desc,
      );
    }

    const { code, state } = request.query;

    if (!state || !code) {
      void reply.type('text/html').code(400);
      return renderPage(
        `${serverName} — Authorization Error`,
        'Authorization Error',
        'Missing code or state parameter.',
      );
    }

    // Look up and consume pending auth
    const pending = consumePending(state);
    if (!pending) {
      void reply.type('text/html').code(400);
      return renderPage(
        `${serverName} — Authorization Error`,
        'Authorization Error',
        'Authorization session expired or invalid.',
      );
    }

    // Exchange code for tokens
    try {
      const params = new URLSearchParams();
      params.set('grant_type', 'authorization_code');
      params.set('code', code);
      params.set('redirect_uri', pending.redirectUri);
      params.set('client_id', pending.clientId);
      params.set('client_secret', pending.clientSecret);
      if (pending.codeVerifier) {
        params.set('code_verifier', pending.codeVerifier);
      }

      const response = await fetch(pending.tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });

      if (!response.ok) {
        const errorText = await response.text();
        void reply.type('text/html').code(502);
        return renderPage(
          `${serverName} — Token Exchange Error`,
          'Token Exchange Error',
          `Failed to exchange authorization code: ${errorText}`,
        );
      }

      // The credential: the token fields (with the provider's others as
      // `extra`, #275) as the store maps them for every refresh too.
      const credential: CredentialFile = {
        provider: pending.provider,
        account: pending.account,
        token_type: 'Bearer',
        obtained_at: new Date().toISOString(),
        tokenUrl: pending.tokenUrl,
        clientId: pending.clientId,
        clientSecret: pending.clientSecret,
        ...tokenFields((await response.json()) as Record<string, unknown>),
      };

      const credDir = config.oauth.credentialDir;
      await fsp.mkdir(credDir, { recursive: true });
      // Under the credential's file lock, which a token refresh holds
      // while it reads, refreshes and writes the same file.
      const filePath = credentialPath(
        credDir,
        pending.provider,
        pending.account,
      );
      await withFileLock(filePath, () => writeCredential(filePath, credential));

      void reply.type('text/html');
      return renderPage(
        `${serverName} — Authorization Complete`,
        'Authorization Complete',
        'Authorization complete — you may close this tab.',
      );
    } catch (err) {
      void reply.type('text/html').code(502);
      return renderPage(
        `${serverName} — Token Exchange Error`,
        'Token Exchange Error',
        `Failed to exchange authorization code: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  });

  return Promise.resolve();
};
