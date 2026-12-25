---
title: 'OpenClaw Integration Guide'
---

# OpenClaw Integration Guide

## Architecture

The plugin is a standard OpenClaw plugin built on `@karmaniverous/jeeves` (the shared core library). `register()` only registers tools: it reads no config, starts no timers and writes no workspace files. It ships its guidance as a skill (`openclaw.plugin.json` `skills`). Live server state comes from `server_status`.

Every tool resolves `apiUrl` and the plugin key (the insider key derived from `pluginKey`) when it runs. The standard tools (`server_status`, `server_config`, `server_config_apply`, `server_service`) come from jeeves' toolset over the server's endpoint catalog and send the key as `k` where the route takes it, so the config tools reach the admin-only `/config` routes. The other tools call the server through `@karmaniverous/jeeves-server-sdk`; the catalog tools take their descriptions and parameters from the catalog. No tool returns a URL carrying the plugin key.

![Plugin Architecture](../../../diagrams/out/openclaw-plugin-architecture.png)

## Installation

```bash
npm install -g @karmaniverous/jeeves
jeeves install server --config-root /path/to/config
```

`jeeves install` runs `openclaw plugins install npm:@karmaniverous/jeeves-server-openclaw@<version> --pin --accept-capabilities --force`, writes `plugins.entries.jeeves-server-openclaw.config` (`configRoot`, `apiUrl`, and, after the install, a `pluginKey` kept equal to the server config's `consumers.jeeves-server-openclaw.key`) and removes any legacy `extensions/jeeves-server-openclaw` copy. Restart the OpenClaw gateway afterwards. `jeeves update server` upgrades the plugin.

## Configuration

### Server Config

The plugin's key is consumer config (jeeves 0.13; Decisions 83, 85). The plugin declares it in its `package.json` as `jeeves.consumerConfig` (parent `server`, a slice `{ key }`, `key` synced with `pluginKey`), and `jeeves install` writes the slice into the server's config, copying the plugin's `pluginKey` into it or generating a seed for both:

```json
{
  "keys": { "_internal": "your-internal-seed" },
  "consumers": {
    "jeeves-server-openclaw": { "key": "hex-seed", "$secrets": ["key"] }
  }
}
```

The server accepts a slice's `key` as an unscoped machine key named by the consumer id (`jeeves-server-openclaw`); a consumer id that is also a name under `keys` is a config error, and `GET /config` shows the slice's `$secrets` fields as `[REDACTED]`. A 3.16 config's `_plugin` key keeps working in 3.17, beside the slice or alone (it must be unscoped, enforced by the Zod schema); it is removed in 4.0.0. Restart a server older than 3.22 after `jeeves install` writes the slice (3.22 loads it by itself).

While the gateway runs, `jeeves install` installs the plugin before it writes `pluginKey`, so the plugin registers without a key and its calls go without one until the gateway reloads it with the key.

### OpenClaw Config

In `openclaw.json`, configure the plugin entry:

```json
{
  "plugins": {
    "entries": {
      "jeeves-server-openclaw": {
        "enabled": true,
        "config": {
          "apiUrl": "http://127.0.0.1:1934",
          "pluginKey": "same-hex-seed-as-the-server-slice-key",
          "configRoot": "/path/to/config"
        }
      }
    }
  }
}
```

| Config field | Required | Default | Description |
| --- | --- | --- | --- |
| `apiUrl` | No | `http://127.0.0.1:1934` | jeeves-server API base URL |
| `pluginKey` | No | — | The plugin's key seed (for authenticated API calls): the server config's `consumers.jeeves-server-openclaw.key`, or `keys._plugin`. Written by `jeeves install` |
| `configRoot` | For `server_service install` | — | Platform config root directory. Core derives component config dirs from this path. Set via plugin config or `JEEVES_CONFIG_ROOT` env var. While unset, `server_service install` is unavailable, other tools work, and links are not rewritten to `publicUrl`. |

### Lazy `configRoot`

`jeeves install` writes the plugin config before it runs `openclaw plugins install`, but the plugin can still load without one (installed by hand with `openclaw plugins install`, or its config removed), so it never needs `configRoot` to load:

- Registration always succeeds. When neither the plugin config nor `JEEVES_CONFIG_ROOT` provides `configRoot`, the plugin logs one warning.
- `configRoot` is resolved (plugin config, then `JEEVES_CONFIG_ROOT`) each time a tool runs, and core `init()` runs on first use.
- Until it is set, every tool returns: `configRoot not configured — set plugins.entries.jeeves-server-openclaw.config.configRoot in the plugin config or the JEEVES_CONFIG_ROOT environment variable`.

The plugin reads `publicUrl` from the server’s own config at `{configRoot}/jeeves-server/config.json`. See the [Setup guide](../../service/guides/setup.md#public-url) for details.

## Tools

### Server Tools

| Tool | Purpose |
| --- | --- |
| `server_status` | Server health: version, uptime, port, Chrome availability, export formats, auth info |
| `server_browse` | Get file/directory metadata and listings |
| `server_link_info` | Query available link types for a path |
| `server_drives` | List available root drives/labels |
| `server_share` | Generate share links (with `rawUrl` for file shares, plain or deep; none for directories) with optional expiry (`expiryDays`; omitted, the link never expires), depth, insider audience, and outsider policy enforcement |
| `server_export` | Download URL for an export, in a format the server lists for the path (the `exportLinks` of `server_link_info`; PDF/DOCX for Markdown and for documents the watcher renders as Markdown, ZIP/Tar for directories, SVG/PNG/PDF for Mermaid, SVG/PNG for PlantUML (plus PDF when a PlantUML jar is configured); another format is a tool error naming the listed ones): unkeyed, for an insider's browser session, or with `share: { expiryDays? }` derived from a signed share (files only: directory archives are insider-only, so `share` with `zip`/`tar` is a tool error). Never fetches the export and never carries the plugin key |
| `server_export_cache_clear` | Clear export and diagram caches for a path |
| `server_file_write` | Overwrite file content (insider-only) |
| `server_file_mutate` | Apply structured mutations to `.md` files: edit-block, delete-block, insert-block, edit-cell, toggle-checkbox (insider-only). Pass `expected` (the addressed lines as you read them) to get 409 `SERVER_CONFLICT` instead of overwriting a file that changed; line endings are kept |
| `server_auth_status` | Check current authentication status (no auth required) |
| `server_event_status` | Query event gateway schemas and recent event log entries |
| `server_resolve_path` | Convert an absolute filesystem path to a server browse path and optional public URL |
| `server_config` | Query resolved server configuration (supports JSONPath) |
| `server_config_apply` | Apply a configuration patch to the running server |
| `server_service` | Manage the system service (install, uninstall, start, stop, restart, status) |

### OAuth Tools

| Tool | Purpose |
| --- | --- |
| `oauth_authorize` | Initiate OAuth2 authorization flow (returns auth URL for user to open) |
| `oauth_status` | Check credential existence and expiry for a provider/account |
| `oauth_token` | Retrieve a valid access token (auto-refreshes if expired; `refresh: true` refreshes now, e.g. after the provider answered 401). Its `extra` holds the provider's other token fields (Salesforce `instance_url`), never a token |

The plugin needs jeeves-server 3.16 or later. 0.16.0 removed `server_rotate_key` and made `server_export` return a URL; see [Migrating to 3.16](../../service/guides/migrating-to-3.16.md#openclaw-plugin-0160).

## Skill and Live State

The plugin writes nothing to TOOLS.md or any other workspace file. Guidance ships in the `jeeves-server` skill (declared in `openclaw.plugin.json`, with `name`/`description` frontmatter checked by a test). For live capabilities (export formats, diagram support, event schemas, insider count), call `server_status`.

The plugin registers no conversation hooks, so it needs no `hooks.allowConversationAccess` grant.

## Uninstalling

```bash
jeeves uninstall
```

`jeeves uninstall` removes the Jeeves plugins (use `--dry-run` to preview the `openclaw` commands). To remove only this plugin, run `openclaw plugins uninstall jeeves-server-openclaw`. A `## Server` section left in TOOLS.md by an older version is no longer maintained; `jeeves uninstall` strips the legacy TOOLS.md block.
