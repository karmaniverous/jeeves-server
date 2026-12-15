---
title: Migrating to 3.20
---

# Migrating to 3.20

jeeves-server 3.20.0 is additive: with no `claude` block, no plugin package installed, no insider event routes and no `raw` block, an existing caller, config or document keeps working unchanged. It is released together with `@karmaniverous/jeeves-server-core` 0.9.0, `@karmaniverous/jeeves-server-mcp` 0.4.0, `@karmaniverous/jeeves-server-sdk` 0.6.0 and the OpenClaw plugin 0.20.0 (dependency updates only), and every package moves to `@karmaniverous/jeeves` `^0.17.0`.

## New: insider routes

An event route marked `"insiders": true` takes only events insiders send as themselves: with their MCP key in the `X-Jeeves-Event-Key` header at `/event`. The server stamps the insider on each one (a top-level `identity` and `receivedAt` in what the command reads), and webhooks never reach such a route. A failed command on one is retried three times from `<eventQueue>.retry.jsonl` ([Event Gateway](./event-gateway.md#insider-routes)). Without an insider route, `/event` answers as before; a request with `X-Jeeves-Event-Key` that is no insider's MCP key is refused with `401`. An `X-Event-Key` header (Bitbucket sends one) is ignored, as in 3.19.

## New: `server_record`

`POST /api/record`, the MCP tool `server_record`, files a record (`jeeves.claude.record`) to the insider routes as the caller. It needs a grant at `write` or above, or an insider's MCP key; any other credential is `403` naming `write`. A retry with the same `recordId` within a day gets the same `receivedAt` ([Event Gateway](./event-gateway.md#insider-routes)). MCP clients see one more tool (23, from 22).

## New: trusted paths for static apps

Since 3.17.0, every HTML, XHTML, SVG and XML file served by `/api/raw` carries `Content-Security-Policy: sandbox`, so a static app served from the corpus (an `index.html` that loads its own `app.js` and fetches its data) shows its markup and runs nothing. `raw.trustedPaths` restores such apps: list the folders they live in, as globs written and matched like scopes (case-insensitively; exclusions with `!` are refused).

```json
{ "raw": { "trustedPaths": ["/j/apps/my-app/**"] } }
```

Under a listed path those files keep `X-Content-Type-Options: nosniff` and lose only the sandbox, whatever credential opens them (a session, a key or a share link); `download=1` still downloads, and the diagram routes' SVG stays sandboxed. A browser doesn't carry a page's query (a share link's `k`) to the files the page loads by relative URL, so an app opened through a share link loads its own scripts and data only if it adds that query itself; opened in a signed-in session it works as is. Listing a path says that whoever can write there is trusted to publish script on the server's origin, which runs as whoever opens it; write access stays governed by scopes. With no `raw` block nothing changes. `GET /config` shows the block only when it is set.

## New: the `claude` block and the MCP text

An optional `claude` block configures the Claude plugin the instance generates and serves ([Setup](./setup.md)): `description`, `orientationFile`, `privacyPolicyUrl`, `jeevesDir`, `pluginDir` and `transcriptRoot`. `GET /config` shows it only when it is set.

- `/mcp`'s instructions now open with a line naming the instance, `This connector is <branding.name> (<public host>).`, so a client connected to two instances can tell their tools apart.
- `server_guide` (the `guide` route and `/mcp`'s skill resource too) gains a section on searching, and ends with a **This instance** section holding `claude.orientationFile`, read on every call.

## New: the Claude plugin, generated and served

With `publicUrl` set and `@karmaniverous/jeeves-server-claude` and `@karmaniverous/jeeves` installed globally, the instance generates its Claude plugin and `jeeves-skills` at start and on each config reload, and serves them ([The Claude plugin](./claude-plugin.md)). Nothing changes for an instance without them.

- New public routes: `GET /claude/marketplace.json` and the version-named zips it names, `GET /claude/<plugin>-<version>.zip`. Both answer 404 while no plugin is served.
- `GET /status` and `server_status` gain a top-level `claude` object (`publicHost`, `marketplaceUrl`, and the name and version of both plugins) while a plugin is served; otherwise it is absent.
- The service declares `@karmaniverous/jeeves-server-claude` as an optional peer dependency: `>=0.1.0-0 <0.2.0` in 3.20.0, and `>=0.1.0-0`, with no upper bound, in the releases after it, so a later plugin line (0.3.0 on) loads as long as its own `jeevesServer` range names the service. An update to it, or to the global `@karmaniverous/jeeves`, takes a service restart.
- The builds live in a folder beside the event queue, named after it (`<eventQueue>.claude/`).

## New: the MCP page is a dashboard

The web UI's **MCP** page now opens with **Claude**: both zips to download for claude.ai (each person, or an organisation Owner once for everyone), the marketplace URL and Claude Code's commands, the versions served and the last generation error. Then **Other MCP clients** (the endpoint, the MCP key and each client's settings, and connecting without a key), **Connected apps**, **Your transcripts** (when your last Claude transcript arrived, and a link to your folder under `claude.transcriptRoot`) and **The instance** (version, health and uptime).

- Claude's apps connect through the plugin: the page and [Using Jeeves from your AI client](./mcp-for-users.md) no longer show a hand-added claude.ai connector, Claude Code's commands with or without a key, or Claude Desktop through `mcp-remote`.
- New route `GET /api/claude` (`claudeDashboard`, browser sessions only, never cached): what is served with both zip URLs, the last generation error (its message to admins only), and the caller's transcript folder and newest `claude-transcript` run, read from the event log.

## Changed replies

None. Every reply a request got from 3.19.0 is the reply it gets from 3.20.0; the wire baseline, recorded from 3.19.0, holds for every recorded request. A reply that ever has to change is listed here by the name of the test scenario that records it.
