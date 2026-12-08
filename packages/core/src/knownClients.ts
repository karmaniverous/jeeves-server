/**
 * `KNOWN_CLIENTS` (spec 3.19 §8.1, §11; Decisions 158, 160, 164): every legitimate CIMD `client_id` found, shipped with the release so an instance admits them with no client config. An instance's `authorizationServer.clients.allow` only adds to it, and `clients.known: false` drops it. Every entry is an exact `client_id` URL, which must also pass the `clients.allow` entry rule. Each document was fetched on the date in `checked`, its `client_id` found equal to its URL and its metadata accepted by the service's `clientMetadataSchema`. Pure data.
 *
 * Group A: the vendor documents the URL. Group B: the document is live on the vendor's own domain, but nothing first-party says the client sends it (the evidence names what there is).
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { clientAllowEntrySchema } from './configAuthorizationServer.js';
import { parsePlainHttpsUrl } from './httpsUrl.js';

/** One known client. */
export const knownClientSchema = z.object({
  /**
   * Its `client_id`: the URL of its Client ID Metadata Document, a valid
   * `clients.allow` entry that is an exact URL, never a prefix (Decision 164).
   */
  clientId: clientAllowEntrySchema.refine(
    // The parsed path, as the allow-list matches: `/oauth/.` is a prefix too.
    (value) => parsePlainHttpsUrl(value)?.pathname.endsWith('/') !== true,
    'A known client is an exact client_id URL, not a prefix ending in /',
  ),
  /** The client, as people know it. */
  name: z.string().min(1),
  /** The URL showing the document is the client's. */
  evidence: z.url(),
  /** The date (`YYYY-MM-DD`) its document was last fetched and checked. */
  checked: z.iso.date(),
});

/** One known client. */
export type KnownClient = z.infer<typeof knownClientSchema>;

/** The source every group B entry from oauth.net's list cites. */
const OAUTH_NET = 'https://oauth.net/2/client-id-metadata-document/';

/** The date S2r fetched and checked every document. */
const S2R = '2026-12-08';

/** Every legitimate CIMD client found (spec §11, groups A and B). */
export const KNOWN_CLIENTS: readonly KnownClient[] = [
  // Group A: the vendor documents the URL.

  // claude.ai, Claude Desktop, mobile and Cowork share one client (redirect
  // https://claude.ai/api/mcp/auth_callback); proven live by row S2b.
  {
    clientId: 'https://claude.ai/oauth/mcp-oauth-client-metadata',
    name: 'Claude',
    evidence:
      'https://claude.com/docs/connectors/building/enterprise-managed-auth',
    checked: S2R,
  },
  // Key-less Claude Code (CLI, desktop, IDE); loopback redirects, the port
  // relaxed; proven live by row S2b.
  {
    clientId: 'https://claude.ai/oauth/claude-code-client-metadata',
    name: 'Claude Code',
    evidence:
      'https://claude.com/docs/connectors/building/authentication#callback-urls',
    checked: S2R,
  },
  // VS Code stable, GitHub Copilot in VS Code included: `authClientIdMetadataUrl`
  // in the shipped product.json; CIMD after a configured client, before DCR.
  {
    clientId: 'https://vscode.dev/oauth/client-metadata.json',
    name: 'Visual Studio Code',
    evidence:
      'https://github.com/microsoft/vscode-docs/blob/main/api/extension-guides/ai/mcp.md',
    checked: S2R,
  },
  // Zed: `CIMD_URL` in its MCP OAuth client; CIMD first, then DCR.
  {
    clientId: 'https://zed.dev/oauth/client-metadata.json',
    name: 'Zed',
    evidence:
      'https://github.com/zed-industries/zed/blob/main/crates/context_server/src/oauth.rs',
    checked: S2R,
  },
  // Goose; GOOSE_MCP_OAUTH_CLIENT_METADATA_URL can replace it.
  {
    clientId: 'https://goose-docs.ai/oauth/client-metadata.json',
    name: 'Goose',
    evidence:
      'https://github.com/block/goose/blob/main/crates/goose/src/oauth/mod.rs',
    checked: S2R,
  },
  // Kiro IDE 1.4.178+ and CLI 3.2.0+; CIMD when the server offers no DCR.
  {
    clientId: 'https://kiro.dev/oauth/client-metadata.json',
    name: 'Kiro',
    evidence: 'https://kiro.dev/docs/mcp/configuration/',
    checked: S2R,
  },
  // OpenAI Codex CLI. Its per-server form (/oauth/codex/<id>/client.json) is
  // used only when the metadata lacks RFC 9207 `iss`; ours has it
  // (Decision 164).
  {
    clientId: 'https://chatgpt.com/oauth/codex/client.json',
    name: 'Codex',
    evidence:
      'https://github.com/openai/codex/blob/main/codex-rs/rmcp-client/src/oauth_client_registration.rs',
    checked: S2R,
  },
  // ChatGPT (connectors, developer mode, Apps SDK). Its document names
  // `private_key_jwt` and lists `none` among its methods, so it is a public
  // client (Decision 161). Seen sending this plain form by row S2b
  // (Decision 164).
  {
    clientId: 'https://chatgpt.com/oauth/client.json',
    name: 'ChatGPT',
    evidence: 'https://developers.openai.com/plugins/build/auth',
    checked: S2R,
  },
  // GitHub Copilot CLI 1.0.83+ (changelog v1.0.83); fetched and checked by
  // Jeeves, since S2r's sandbox couldn't reach github.com.
  {
    clientId: 'https://github.com/copilot/cli/client-metadata.json',
    name: 'GitHub Copilot CLI',
    evidence: 'https://github.com/github/copilot-cli/blob/main/changelog.md',
    checked: S2R,
  },
  // The GitHub Copilot desktop app; fetched and checked by Jeeves, as above.
  {
    clientId: 'https://github.com/copilot/desktop/client-metadata.json',
    name: 'GitHub Copilot',
    evidence:
      'https://github.com/MicrosoftDocs/entra-docs/blob/main/docs/agent-id/client-id-metadata-documents.md',
    checked: S2R,
  },

  // Group B: live on the vendor's domain, no first-party statement that the
  // client sends it.

  // VS Code Insiders: the same client on its own host; evidence is the
  // document itself.
  {
    clientId: 'https://insiders.vscode.dev/oauth/client-metadata.json',
    name: 'Visual Studio Code Insiders',
    evidence: 'https://insiders.vscode.dev/oauth/client-metadata.json',
    checked: S2R,
  },
  // Cursor: in use, but "not officially announced" (Cursor staff, forum
  // thread 148096, 2026-11-02); allow-listed by Backstage. Its document also
  // lists grok.com's callback, which the consent page shows.
  {
    clientId: 'https://cursor.com/oauth/mcp-client.json',
    name: 'Cursor',
    evidence: 'https://github.com/backstage/backstage/pull/36568',
    checked: S2R,
  },
  // Postman: its docs describe DCR only.
  {
    clientId: 'https://www.postman.com/.well-known/oauth/client-metadata.json',
    name: 'Postman',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // MCPJam: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://www.mcpjam.com/.well-known/oauth/client-metadata.json',
    name: 'MCPJam',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // Google Antigravity: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://antigravity.google/oauth/client-metadata.json',
    name: 'Google Antigravity',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // Amp: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://ampcode.com/oauth/client-metadata.json',
    name: 'Amp',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // Grok: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://grok.com/oauth/mcp-client.json',
    name: 'Grok',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // opencode: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://opencode.ai/oauth/opencode/client.json',
    name: 'opencode',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // Kilo Code: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://kilo.ai/docs/oauth/kilo/client.json',
    name: 'Kilo Code',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // Mastra Code: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://code.mastra.ai/.well-known/oauth-client/mastracode.json',
    name: 'Mastra Code',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // Factory Droid: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://api.factory.ai/mcp/oauth-client',
    name: 'Factory Droid',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // ToolHive: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://toolhive.dev/oauth/client-metadata.json',
    name: 'ToolHive',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // Replit: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://replit.com/oauth/client.json',
    name: 'Replit',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // Perplexity: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://www.perplexity.ai/.well-known/mcp-client.json',
    name: 'Perplexity',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // Devin: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://api.devin.ai/mcp/oauth/client-metadata.json',
    name: 'Devin',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // Dust: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://dust.tt/.well-known/oauth-client.json',
    name: 'Dust',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // Linear: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://linear.app/.well-known/oauth-client-metadata/mcp.json',
    name: 'Linear',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // Lovable: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://api.lovable.dev/.well-known/oauth-client',
    name: 'Lovable',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // LobeHub: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://app.lobehub.com/oauth/connector/client-metadata.json',
    name: 'LobeHub',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // HuggingChat: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://huggingface.co/chat/api/mcp/oauth/client-metadata',
    name: 'HuggingChat',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // Onyx: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://cloud.onyx.app/api/mcp/oauth/client-metadata',
    name: 'Onyx',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // Glama MCP Inspector: oauth.net's list; document fetched 2026-12-08.
  {
    clientId: 'https://glama.ai/mcp/inspector/oauth/client-metadata.json',
    name: 'Glama MCP Inspector',
    evidence: OAUTH_NET,
    checked: S2R,
  },
  // Notion: oauth.net lists www.notion.so/…, which redirects to this URL.
  {
    clientId: 'https://app.notion.com/oauth/mcp-client-metadata.json',
    name: 'Notion',
    evidence: OAUTH_NET,
    checked: S2R,
  },
];
