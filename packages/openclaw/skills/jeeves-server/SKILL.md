---
name: jeeves-server
description: >
  jeeves-server: file browsing, share and insider links, PDF/DOCX export, path resolution, .md edits, event gateway, OAuth tokens, config, diagnostics.
---

# Jeeves Server Skill

Operate and interact with a jeeves-server 3.17 deployment through the plugin's tools: browse, share, export links, edits, events, OAuth tokens, config and diagnostics.

## Tools

| Tool | Purpose |
| --- | --- |
| `server_status` | Version, uptime, Chrome, export formats, auth summary, events, event queue progress |
| `server_config` | Resolved server config (JSONPath filter); admin-only route, sent with the plugin key |
| `server_config_apply` | Apply a config patch (or `replace`); admin-only route, sent with the plugin key |
| `server_service` | Install, uninstall, start, stop, restart or query the system service |
| `server_drives` | Configured roots (Windows drives, Linux `roots`) |
| `server_browse` | Directory listing or file metadata for a browse path |
| `server_link_info` | `pageUrl`, `rawUrl`, `downloadUrl` and export links for a path |
| `server_resolve_path` | Absolute filesystem path → browse path, browse URL and public URL |
| `server_share` | Share link (`expiryDays`, `depth`, `dirs`, or `insiders` for an audience); `rawUrl` for file shares |
| `server_export` | **Download URL** (not bytes) in a format the server lists for the path (`server_link_info` `exportLinks`): `pdf`/`docx` (Markdown, and documents the watcher renders as Markdown, e.g. JSON), `zip`/`tar` (directories), `svg`/`png`/`pdf` (Mermaid), `svg`/`png` (PlantUML, plus `pdf` when a PlantUML jar is configured). No formats for a non-Markdown file: the watcher doesn't render it as Markdown, or is unreachable. Unkeyed (insider browser session) or `share: { expiryDays? }` for a URL anyone can open (files only: `share` with `zip`/`tar` is an error, archives are insider-only) |
| `server_export_cache_clear` | Clear cached exports and diagrams of a file or a directory tree |
| `server_file_write` | Overwrite an existing file (insider). Pass `expectedSha256` (the hex SHA-256 of the file's bytes as you last read them; `GET /api/file/<path>` answers it as `sha256`) to get 409 `SERVER_CONFLICT` instead of overwriting a file that changed since; the reply carries the new `sha256`. From 3.22 the server's own config file needs it (400 without) |
| `server_file_mutate` | `.md` edits: `edit-block`, `delete-block`, `insert-block`, `edit-cell`, `toggle-checkbox` (insider). Pass `expected` (the addressed lines as you read them) to get 409 `SERVER_CONFLICT` instead of overwriting a file that changed; line endings are kept |
| `server_auth_status` | Who the server thinks is calling (sent without a key) |
| `server_event_status` | Event schemas and recent event log entries (`limit`, default 20) |
| `oauth_authorize` / `oauth_status` / `oauth_token` | OAuth2 credentials: start authorization, check, get a (refreshed) access token. `oauth_token` `refresh: true` forces a refresh (after the provider answered 401); its `extra` holds the provider's other token fields (Salesforce `instance_url`) |

No tool returns a URL carrying the plugin key. `server_rotate_key` no longer exists (machine keys can't rotate). URLs are rewritten to the server's `publicUrl` (read from `{configRoot}/jeeves-server/config.json` or `JEEVES_SERVER_PUBLIC_URL`; it is not a plugin setting).

## Paths and routes

Browse paths are `{root}/{path}`: `J:\domains\readme.md` → `j/domains/readme.md` (drop the colon, lowercase the drive, forward slashes). Every tool's `path` is a browse path: convert a filesystem path with `server_resolve_path`.

| Prefix | Serves |
| --- | --- |
| `/browse/<path>` | Web UI: the link to give people |
| `/api/raw/<path>` | File bytes; `?download=1` always downloads, with the file's name |
| `/api/export/<path>?format=…` | PDF/DOCX (Markdown), ZIP/tar (directories, insiders only) |
| `/api/mermaid-export/<path>`, `/api/plantuml-export/<path>` | Diagram exports (formats in link info) |
| `/api/link-info/<path>` | Available links and export formats |
| `/health`, `/status`, `/openapi.json` | No credentials needed |

**Raw and export links from a share link:** content routes verify the key against the path after the prefix, so replacing `/browse/` with `/api/raw/` or `/api/export/` in a share URL, keeping the whole query (`k`, and `exp`, `d`, `dirs`, `s` when present), gives a working link. Add `download=1` beside them to force a download. Links carry the key as `k` (the old `key` still works; `k` wins).

## Access model

- **Insiders** sign in (Google, email magic link) or use an insider/machine key; **outsiders** need a share link. Identities carry scopes (picomatch globs: `/**` for a tree, `/*` for direct children).
- **Navigation** routes (listings, link info, drives) admit an in-scope path or an ancestor of one; **content** routes (file, raw, export, diagram exports) need the path itself in scope; both accept share credentials for that path.
- **Insider** routes (share, share-for, resolve-path, search, OAuth, runner proxy, writes, mutations, cache clear, archives) need an identity; share keys get `403 SERVER_INSIDER_REQUIRED`. Paths they address must be in the caller's scopes. Scoped machine keys get no OAuth tokens (`403 SERVER_FORBIDDEN`). The runner proxy forwards only list/read jobs and runs, run, `PATCH` enable/disable and status; any other `/api/runner/*` path (the runner's `/config` included) is `404 SERVER_NOT_FOUND` for everyone.
- **Levels** (3.24): an entry of a scope can be `{ path, level }` with `read`, `write` or `destructive` (delete, move, rename). An allow gives its level and those before it, a deny takes its level and those after it, and an entry without a level counts for everything. `browse`, `drives` and `fileContent` then answer `level`; `GET /api/auth/status?check=<path>` (repeated, at most 50) says the caller's level on each path. The runner proxy goes by the path `/runner`, which only a `deny` directly in a person's own entry closes.
- **Admin** routes (`/config`, `/config/apply`, `/api/events`) need an identity with **no scopes configured**: an unscoped insider or machine key such as the plugin's own key. MCP keys are never admins. Any scope, even `allow: ['/**']`, gets `403 SERVER_FORBIDDEN`.
- `/status` is public but hides `health.events[].cmd` and `health.chrome.path` from non-admin callers.
- **Before posting an insider link** to someone, check their scope covers the path. One `server_config` call with JSONPath `$.resolvedInsiders` lists every insider as `{ email, scopes }`, named scopes already expanded to globs (or `{ path, level }`, any level of which allows reading; a `deny` from `write` on doesn't stop it) and seeds redacted; `scopes: null` is unscoped (everything). `$.insiders` is the file's shape, not the running config's, and returns `[]`. The browse path (leading `/`, matched case-insensitively) is covered when it matches no `explicitDeny` glob and either matches an `explicitAllow` glob or matches an `allow` glob and no `deny` glob (for a file; a directory is also browsable as an ancestor of an allowed path, and the server's own check stays authoritative). `server_share` with `insiders` makes the same check, but it treats an address that isn't an insider as an outsider and returns an outsider link, so check the list first. Not covered: don't create a share link on your own judgement; say a human insider has to share it.
- Share links: plain links never expire unless `expiryDays` is given. A plain directory share covers the whole tree; `depth`/`dirs` make a deep share (each followed link or opened directory costs one level). An `outsiderPolicy` can restrict what may be shared outside.

## Errors

Every API error is `{ statusCode, code?, error, message }`. Branch on `code`:

| Code | Status | Meaning |
| --- | --- | --- |
| `SERVER_UNAUTHORIZED` | 401 | No valid credential |
| `SERVER_OUT_OF_SCOPE` / `SERVER_FORBIDDEN` / `SERVER_INSIDER_REQUIRED` | 403 | Outside scopes, or a level the scopes don't give there (the message names it) / scoped caller on an admin route / share key on an insider route |
| `SERVER_NOT_FOUND` | 404 | Nothing there (or a path under no root) |
| `SERVER_INVALID_PATH`, `SERVER_INVALID_REQUEST`, `FST_ERR_VALIDATION` | 400 | Bad path, bad value, field failed the schema |
| `SERVER_NOT_A_FILE` / `SERVER_NOT_A_DIRECTORY` / `SERVER_EXPORT_UNSUPPORTED` | 400 | Wrong kind of path or format |
| `SERVER_EXPORT_FAILED` / `SERVER_WATCHER_UNAVAILABLE` | 502 | Render failed / watcher down (also for watcher-rendered exports) |
| `SERVER_CHROME_UNAVAILABLE` / `SERVER_RUNNER_UNAVAILABLE` | 503 | No Chrome for PDF / runner unreachable |
| `SERVER_CONFLICT` / `SERVER_ARCHIVE_TOO_LARGE` | 409 / 413 | Edit raced another change / directory over `maxZipSizeMb` |
| `SERVER_OAUTH_REFRESH_FAILED` / `SERVER_NOT_CONFIGURED` | 401 / 501 | Re-authorize / OAuth not configured |

Other codes (`SERVER_MACHINE_KEY_NOT_ROTATABLE`, `SERVER_SIGN_IN_REJECTED`, `SERVER_EMAIL_UNAVAILABLE`, `SERVER_INTERNAL_KEY_MISSING`, and 3.17's `SERVER_CONFIRMATION_REQUIRED` 428, `SERVER_UNSUPPORTED_MEDIA` 415, `SERVER_TOO_LARGE` 413, `SERVER_INCOMPLETE` 500) and every route are in the API Reference and API & Integration guides. A 500 with no `code` is masked; the detail is in the server log.

## Documents and exports

- Markdown is `.md`, `.markdown`, or any file jeeves-watcher renders as Markdown; all render and export (PDF needs Chrome; DOCX too). Title: front-matter `title`, else the file name.
- **`jeeves:` front matter** is the platform's reserved directive namespace and is hidden from displayed front matter. `jeeves: { print: <name> }` picks a print style from server config `printStyles` for the PDF (not DOCX); the response header `X-Print-Style` names it, or `default` for an unknown name (never an error). `jeeves.printTitle` is a shorter title for the running header of a style that prints one; a style's CSS can read every front matter key (`--fm-<key>`, the exports guide).
- **Known PDF export faults (workaround until [#401](https://github.com/karmaniverous/jeeves-server/issues/401) is fixed; remove this bullet then).** A PDF exported without a named print style ends with a blank last page: a one-line document has `/Count 2`, so real pages = page count - 1. Check page limits against that. Front matter (other than the hidden `jeeves:` keys) prints at the top of page 1 as a code box, so leave it out of documents that people will print.
- Exports are cached by content, style, server version and referenced images; `server_export_cache_clear` forces a re-render.
- Check formats with `server_link_info` before exporting. When handing documents to people, prefer share links over file uploads, and Markdown over DOCX/PDF unless they need a file.

## Event gateway

`POST /event?k=<key>` (a machine key's event key, or one an admin copied from the web UI's **Copy Event Link**, which expires per its `exp` and dies when that admin rotates their key) with a JSON **object** (anything else is `400 FST_ERR_VALIDATION`). The first configured event whose JSON Schema matches wins; an optional JsonMap transform reshapes it; it is queued in `logs/event-queue.jsonl` and run by up to `eventQueueConcurrency` commands at a time. Delivery is at least once (make commands idempotent); timed-out commands are killed with their process tree. `server_status` shows queue progress in `health.eventQueue` (`offset`, `size`, `pendingBytes`, `parseErrors`, `lastCursorReset`, `lastRewind`); `server_event_status` shows schemas and the log (`queue_parse_error`, `queue_cursor_reset`, `queue_rewound` mark queue incidents; unmatched bodies are kept up to 256 KiB, `truncated` marks cut ones).

## Configuration notes

- Config is `{configRoot}/jeeves-server/config.json` (JSON, `${VAR}` substitution). Insider seeds live there too (no `state.json`). Back up `config.json` and the event queue (`logs/event-queue.jsonl` and its `.cursor`); neither is in the package.
- `keys._internal` is required for PDF/DOCX (never an admin). The plugin's key is the consumer slice `consumers.jeeves-server-openclaw.key`, written by `jeeves install` (a 3.16 `keys._plugin`, unscoped, still works). Admin insiders have no `scopes`. `GET /config` redacts every secret, and `config apply` refuses `[REDACTED]` written back (`400 JEEVES_CONFIG_REDACTED_WRITE`).
- `roots` (Linux) maps root ids to paths; `events` maps names to schema + command; `oauth` (`credentialDir`, `providers`) backs the `oauth_*` tools; `go` maps `/go/<slug>` shortlinks; `printStyles` names PDF styles; `exportCachePath` moves the export cache.
- `publicUrl` (or `trustProxyHeaders: true`) is required when email, Google or OAuth login is configured. Mermaid is bundled; PlantUML's jar downloads on install, with npm 12 only when `--allow-scripts` names the server (on updates too; Java optional). PlantUML rendered for an MCP key can't include local files (URL and standard-library includes work); every other caller's can.
- CLI: `jeeves-server config` and `config apply` need an admin key: `--key`, `JEEVES_SERVER_KEY`, or `--config` (derives it from the plugin's slice key, else `keys._plugin`). Failures print `HTTP <status> <code>: <message>`.
- `diagrams.render.maxConcurrent` (default 4) caps local diagram renders at once, for every caller and path; a render waiting longer than `diagrams.render.timeoutMs` fails.

## Setup

Node.js 24.22.2 or later, Chrome/Chromium for PDF, NSSM (Windows) or systemd (Linux), and a reverse proxy (Caddy recommended).

```bash
npm install -g --allow-scripts=@karmaniverous/jeeves-server @karmaniverous/jeeves-server
jeeves-server init --config <config-dir>      # starter config
jeeves-server config validate --config <path>
jeeves-server service install --config <path>
jeeves-server service start
npm install -g @karmaniverous/jeeves
jeeves install server --config-root <config-root>   # plugin + its config (apiUrl, pluginKey = consumers.jeeves-server-openclaw.key)
```

Restart the gateway after installing the plugin, and a server older than 3.22 after `jeeves install` writes the plugin's slice (3.22 loads it by itself). Server and plugin versions go together: server 3.17 with plugin 0.17 and the global jeeves CLI 0.13.

## Troubleshooting

- `configRoot not configured` (only `server_service install` needs it): set `plugins.entries.jeeves-server-openclaw.config.configRoot` or `JEEVES_CONFIG_ROOT`, then restart the gateway.
- `server_config` gets 401/403: the server config's `consumers.jeeves-server-openclaw.key` (or `keys._plugin`) is missing, differs from the plugin's `pluginKey`, or (`_plugin`) has scopes; or a server older than 3.22 wasn't restarted after `jeeves install` wrote the slice.
- Export `502 SERVER_EXPORT_FAILED`: the render page didn't finish (check `keys._internal` and the server log); nothing was cached. `503 SERVER_CHROME_UNAVAILABLE`: fix `chromePath`.
- Server unreachable: `jeeves-server service status`; `apiUrl` (default `http://127.0.0.1:1934`); the proxy's upstream port.
