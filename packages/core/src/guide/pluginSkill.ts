/**
 * The OpenClaw plugin's jeeves-server skill (`SKILL.md`, with its front matter), one source with the MCP guide: the plugin's tools, documents and exports, the event gateway, configuration, setup and troubleshooting, around the shared sections. Pure data.
 *
 * @packageDocumentation
 */

import {
  ACCESS_SECTION,
  ERRORS_SECTION,
  PATHS_SECTION,
} from './skillSections.js';

/** Front matter, title and introduction. */
const PLUGIN_SKILL_HEAD = `---
name: jeeves-server
description: >
  jeeves-server: file browsing, share and insider links, PDF/DOCX export, path resolution, .md edits, event gateway, OAuth tokens, config, diagnostics.
---

# Jeeves Server Skill

Operate and interact with a jeeves-server 3.16 deployment through the plugin's tools: browse, share, export links, edits, events, OAuth tokens, config and diagnostics.
`;

/** The "Tools" section. */
const PLUGIN_TOOLS_SECTION = `## Tools

| Tool | Purpose |
| --- | --- |
| \`server_status\` | Version, uptime, Chrome, export formats, auth summary, events, event queue progress |
| \`server_config\` | Resolved server config (JSONPath filter); admin-only route, sent with the plugin key |
| \`server_config_apply\` | Apply a config patch (or \`replace\`); admin-only route, sent with the plugin key |
| \`server_service\` | Install, uninstall, start, stop, restart or query the system service |
| \`server_drives\` | Configured roots (Windows drives, Linux \`roots\`) |
| \`server_browse\` | Directory listing or file metadata for a browse path |
| \`server_link_info\` | \`pageUrl\`, \`rawUrl\`, \`downloadUrl\` and export links for a path |
| \`server_resolve_path\` | Absolute filesystem path → browse path, browse URL and public URL |
| \`server_share\` | Share link (\`expiryDays\`, \`depth\`, \`dirs\`, or \`insiders\` for an audience); \`rawUrl\` for file shares |
| \`server_export\` | **Download URL** (not bytes) in a format the server lists for the path (\`server_link_info\` \`exportLinks\`): \`pdf\`/\`docx\` (Markdown, and documents the watcher renders as Markdown, e.g. JSON), \`zip\`/\`tar\` (directories), \`svg\`/\`png\`/\`pdf\` (Mermaid), \`svg\`/\`png\` (PlantUML, plus \`pdf\` when a PlantUML jar is configured). No formats for a non-Markdown file: the watcher doesn't render it as Markdown, or is unreachable. Unkeyed (insider browser session) or \`share: { expiryDays? }\` for a URL anyone can open (files only: \`share\` with \`zip\`/\`tar\` is an error, archives are insider-only) |
| \`server_export_cache_clear\` | Clear cached exports and diagrams of a file or a directory tree |
| \`server_file_write\` | Overwrite an existing file (insider). Pass \`expectedSha256\` (the hex SHA-256 of the file's bytes as you last read them; \`GET /api/file/<path>\` answers it as \`sha256\`) to get 409 \`SERVER_CONFLICT\` instead of overwriting a file that changed since; the reply carries the new \`sha256\` |
| \`server_file_mutate\` | \`.md\` edits: \`edit-block\`, \`delete-block\`, \`insert-block\`, \`edit-cell\`, \`toggle-checkbox\` (insider). Pass \`expected\` (the addressed lines as you read them) to get 409 \`SERVER_CONFLICT\` instead of overwriting a file that changed; line endings are kept |
| \`server_auth_status\` | Who the server thinks is calling (sent without a key) |
| \`server_event_status\` | Event schemas and recent event log entries (\`limit\`, default 20) |
| \`oauth_authorize\` / \`oauth_status\` / \`oauth_token\` | OAuth2 credentials: start authorization, check, get a (refreshed) access token. \`oauth_token\` \`refresh: true\` forces a refresh (after the provider answered 401); its \`extra\` holds the provider's other token fields (Salesforce \`instance_url\`) |

No tool returns a URL carrying the plugin key. \`server_rotate_key\` no longer exists (machine keys can't rotate). URLs are rewritten to the server's \`publicUrl\` (read from \`{configRoot}/jeeves-server/config.json\` or \`JEEVES_SERVER_PUBLIC_URL\`; it is not a plugin setting).
`;

/** The "Documents and exports" section. */
const DOCUMENTS_SECTION = `## Documents and exports

- Markdown is \`.md\`, \`.markdown\`, or any file jeeves-watcher renders as Markdown; all render and export (PDF needs Chrome; DOCX too). Title: front-matter \`title\`, else the file name.
- **\`jeeves:\` front matter** is the platform's reserved directive namespace and is hidden from displayed front matter. \`jeeves: { print: <name> }\` picks a print style from server config \`printStyles\` for the PDF (not DOCX); the response header \`X-Print-Style\` names it, or \`default\` for an unknown name (never an error).
- Exports are cached by content, style, server version and referenced images; \`server_export_cache_clear\` forces a re-render.
- Check formats with \`server_link_info\` before exporting. When handing documents to people, prefer share links over file uploads, and Markdown over DOCX/PDF unless they need a file.
`;

/** The "Event gateway" section. */
const EVENTS_SECTION = `## Event gateway

\`POST /event?k=<key>\` (a machine key's event key, or one an admin copied from the web UI's **Copy Event Link**, which expires per its \`exp\` and dies when that admin rotates their key) with a JSON **object** (anything else is \`400 FST_ERR_VALIDATION\`). The first configured event whose JSON Schema matches wins; an optional JsonMap transform reshapes it; it is queued in \`logs/event-queue.jsonl\` and run by up to \`eventQueueConcurrency\` commands at a time. Delivery is at least once (make commands idempotent); timed-out commands are killed with their process tree. \`server_status\` shows queue progress in \`health.eventQueue\` (\`offset\`, \`size\`, \`pendingBytes\`, \`parseErrors\`, \`lastCursorReset\`, \`lastRewind\`); \`server_event_status\` shows schemas and the log (\`queue_parse_error\`, \`queue_cursor_reset\`, \`queue_rewound\` mark queue incidents; unmatched bodies are kept up to 256 KiB, \`truncated\` marks cut ones).
`;

/** The "Configuration notes" section. */
const CONFIG_SECTION = `## Configuration notes

- Config is \`{configRoot}/jeeves-server/config.json\` (JSON, \`\${VAR}\` substitution). Insider seeds live there too (no \`state.json\`). Back up \`config.json\` and the event queue (\`logs/event-queue.jsonl\` and its \`.cursor\`); neither is in the package.
- \`keys._internal\` is required for PDF/DOCX (never an admin); \`keys._plugin\` (unscoped) for the plugin. Admin insiders have no \`scopes\`.
- \`roots\` (Linux) maps root ids to paths; \`events\` maps names to schema + command; \`oauth\` (\`credentialDir\`, \`providers\`) backs the \`oauth_*\` tools; \`go\` maps \`/go/<slug>\` shortlinks; \`printStyles\` names PDF styles; \`exportCachePath\` moves the export cache.
- \`publicUrl\` (or \`trustProxyHeaders: true\`) is required when email, Google or OAuth login is configured. Mermaid is bundled; PlantUML's jar downloads on install (Java optional). PlantUML rendered for an MCP key can't include local files (URL and standard-library includes work); every other caller's can.
- CLI: \`jeeves-server config\` and \`config apply\` need an admin key: \`--key\`, \`JEEVES_SERVER_KEY\`, or \`--config\` (derives it from \`keys._plugin\`).
`;

/** The "Setup" section. */
const SETUP_SECTION = `## Setup

Node.js 24.22.2 or later, Chrome/Chromium for PDF, NSSM (Windows) or systemd (Linux), and a reverse proxy (Caddy recommended).

\`\`\`bash
npm install -g @karmaniverous/jeeves-server
jeeves-server init --config <config-dir>      # starter config
jeeves-server config validate --config <path>
jeeves-server service install --config <path>
jeeves-server service start
npm install -g @karmaniverous/jeeves
jeeves install server --config-root <config-root>   # plugin + its config (apiUrl, pluginKey = keys._plugin)
\`\`\`

Restart the gateway after installing the plugin. Server and plugin versions go together: server 3.16 with plugin 0.16.
`;

/** The "Troubleshooting" section. */
const TROUBLESHOOTING_SECTION = `## Troubleshooting

- \`configRoot not configured\` (only \`server_service install\` needs it): set \`plugins.entries.jeeves-server-openclaw.config.configRoot\` or \`JEEVES_CONFIG_ROOT\`, then restart the gateway.
- \`server_config\` gets 401/403: the server's \`keys._plugin\` is missing, differs from the plugin's \`pluginKey\`, or has scopes.
- Export \`502 SERVER_EXPORT_FAILED\`: the render page didn't finish (check \`keys._internal\` and the server log); nothing was cached. \`503 SERVER_CHROME_UNAVAILABLE\`: fix \`chromePath\`.
- Server unreachable: \`jeeves-server service status\`; \`apiUrl\` (default \`http://127.0.0.1:1934\`); the proxy's upstream port.
`;

/** The plugin's `SKILL.md`. */
export const SERVER_PLUGIN_SKILL = [
  PLUGIN_SKILL_HEAD,
  PLUGIN_TOOLS_SECTION,
  PATHS_SECTION,
  ACCESS_SECTION,
  ERRORS_SECTION,
  DOCUMENTS_SECTION,
  EVENTS_SECTION,
  CONFIG_SECTION,
  SETUP_SECTION,
  TROUBLESHOOTING_SECTION,
].join('\n');
