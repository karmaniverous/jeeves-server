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

## Changed replies

None. Every reply a request got from 3.19.0 is the reply it gets from 3.20.0; the wire baseline, recorded from 3.19.0, holds for every recorded request. A reply that ever has to change is listed here by the name of the test scenario that records it.
