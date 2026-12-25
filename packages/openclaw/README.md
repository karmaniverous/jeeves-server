# @karmaniverous/jeeves-server-openclaw

OpenClaw plugin for Jeeves Server. A standard OpenClaw plugin built on the `@karmaniverous/jeeves` core: it registers tools and ships a skill, and writes no workspace content at runtime.

Provides agents with tools for:

- Server status and capabilities
- File/directory browsing, metadata, and drive listing
- File writing and structured mutation
- Share link generation (with insider/outsider audience support)
- Export download URLs (PDF/DOCX/ZIP/Tar/SVG/PNG) and cache management
- Auth status
- Event gateway visibility
- OAuth2 credential management (authorize, status, token retrieval)

Tools take browse paths (`<root>/<path>`), not filesystem paths: convert one with `server_resolve_path`. `server_export` offers the formats the server lists for the path (the `exportLinks` of `server_link_info`): PDF/DOCX for Markdown documents and for documents the watcher renders as Markdown, ZIP/Tar for directories, SVG/PNG/PDF for Mermaid sources, SVG/PNG for PlantUML sources (plus PDF when a PlantUML jar is configured).

## Upgrading from 0.16

0.17.0 needs jeeves-server 3.17 and the global `@karmaniverous/jeeves` CLI 0.13 (install them together). It adds no tools; `server_file_write` takes an optional `expectedSha256`. The plugin's key becomes consumer config: the plugin declares it in its `package.json` (`jeeves.consumerConfig`), and `jeeves install` (0.13) keeps the server config's `consumers.jeeves-server-openclaw.key` equal to the plugin's `pluginKey` (below). A server config that still has only `keys._plugin` keeps working in 3.17. See [Migrating to 3.17 → The plugin's key as consumer config](../service/guides/migrating-to-3.17.md#the-plugins-key-as-consumer-config).

## Upgrading from 0.15

0.16.0 needs jeeves-server 3.16 (install both together) and Node.js 24.22.2 or later. `server_rotate_key` is removed (the plugin's machine key can never rotate), `server_export` returns a download URL instead of fetching the export, and `server_config` / `server_config_apply` send the plugin key because `/config` is admin-only (keep the server's `keys._plugin` unscoped). See [Migrating to 3.16](../service/guides/migrating-to-3.16.md#openclaw-plugin-0160).

## Install

```bash
npm install -g @karmaniverous/jeeves
jeeves install server --config-root /path/to/config
# Restart the OpenClaw gateway after installing
```

`jeeves install` runs `openclaw plugins install npm:@karmaniverous/jeeves-server-openclaw@<version> --pin --accept-capabilities --force` and writes the plugin config below. There is no plugin-specific installer.

### Checked against `@karmaniverous/jeeves` 0.11.0

The install behaviour this plugin documents was checked against jeeves 0.11.0's `jeeves install`, `update` and `uninstall` source (jeeves-server 3.16.0). It matches: the `openclaw plugins install` command line above; the config written to `plugins.entries.jeeves-server-openclaw.config` (`configRoot` from `--config-root`, required; `apiUrl`, default `http://127.0.0.1:1934`; `pluginKey`); removal of a legacy `extensions/jeeves-server-openclaw` copy; `jeeves update server`; `jeeves uninstall` (`--dry-run`, legacy TOOLS.md block); no gateway restart. jeeves 0.11.0 adds or differs in:

- **Order:** the plugin config is written (one `openclaw config set --batch-file`) _before_ `openclaw plugins install` (the 3.15.0 docs said after). The plugin still loads without `configRoot`, for an install by hand or a removed config.
- **`pluginKey` sync (jeeves 0.11 and 0.12):** the server's literal `keys._plugin` (in `<configRoot>/jeeves-server/config.json`) wins; with no server key the plugin's key is copied there; with neither, one is generated and written to both; if they differ, install fails before any change unless `--server-plugin-key` is passed. A `${VAR}` server key is never overwritten. jeeves 0.13 replaces this with consumer config (below).
- **Skips** `openclaw plugins install` when the plugin is already installed at the resolved version (unless `--force-reinstall`); a legacy copy is removed only after the install succeeds, and only when its `package.json` names this package.
- **Also** renders the platform content (SOUL.md and AGENTS.md managed blocks), wires skills and runs `patch-openclaw` (skip with `--content-only` or `--skip-patch`); `jeeves update` fills in missing plugin config.

### Consumer config (`@karmaniverous/jeeves` 0.13)

0.17.0 declares its key in its `package.json` as `jeeves.consumerConfig` (Decision 83): parent `server`, a slice `{ key }`, and `key` kept equal to the plugin config's `pluginKey`. `jeeves install` and `jeeves update` (0.13) read the declaration, write the server config's `consumers.jeeves-server-openclaw` slice (`{ "key": "<seed>", "$secrets": ["key"] }`), copying the plugin's `pluginKey` into it or generating a seed for both, and write `pluginKey` after the install; restart a server older than 3.22 afterwards (3.22 loads the change by itself). The plugin registers without `pluginKey` (its calls go without a key until the gateway reloads it). jeeves 0.13 no longer writes `keys._plugin`, which 3.17 still accepts beside the slice; removing it is a 4.0.0 change.

## Configuration

### Server

`jeeves install` writes the plugin's key as a consumer slice (above). By hand, add either the slice or an unscoped `_plugin` key (3.16 configs); both are unscoped machine keys, and a host may have both with the same seed:

```json
{
  "consumers": {
    "jeeves-server-openclaw": { "key": "<seed>", "$secrets": ["key"] }
  }
}
```

```json
{ "keys": { "_plugin": "<seed>" } }
```

### OpenClaw

```json
{
  "plugins": {
    "entries": {
      "jeeves-server-openclaw": {
        "enabled": true,
        "config": {
          "apiUrl": "http://127.0.0.1:1934",
          "pluginKey": "<same-seed-as-the-server's-plugin-key>",
          "configRoot": "j:/config"
        }
      }
    }
  }
}
```

| Config | Default | Description |
| --- | --- | --- |
| `apiUrl` | `http://127.0.0.1:1934` | Server API base URL |
| `pluginKey` | — | The plugin's key seed: the server config's `consumers.jeeves-server-openclaw.key` (or `keys._plugin`). Written by `jeeves install` |
| `configRoot` | — | Platform config root (core derives component config dirs). Falls back to the `JEEVES_CONFIG_ROOT` env var. |

The plugin always loads, even before `configRoot` is set: it logs one warning. Tools that only call the server's HTTP API keep working (without `publicUrl` rewriting). Only calls that read `configRoot` (`server_service` with `action: install`) return a `configRoot not configured` error until you set `configRoot` in the plugin config or `JEEVES_CONFIG_ROOT`. The root is read when a tool runs, not at registration.

URLs returned by tools are rewritten to the server's `publicUrl`, read from `{configRoot}/jeeves-server/config.json` (or the `JEEVES_SERVER_PUBLIC_URL` env var).

## Docs

- [Migrating to 3.16](../service/guides/migrating-to-3.16.md): breaking changes in the server 3.16.0 and this plugin 0.16.0
- [OpenClaw Integration](./guides/openclaw-integration.md) — Full configuration, tool reference, architecture
