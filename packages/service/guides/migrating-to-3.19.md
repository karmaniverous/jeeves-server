---
title: Migrating to 3.19
---

# Migrating to 3.19

jeeves-server 3.19.0 can be an OAuth 2.1 authorization server for its MCP endpoint, so every insider can connect claude.ai, ChatGPT, Claude Code without a key and other OAuth-capable MCP clients to `/mcp` as themselves, whether they sign in with Google or by an emailed link. It is **off by default**, and with it off an existing caller, config or document keeps working unchanged except for four additions that are always there ([Always there](#always-there)). It is released together with `@karmaniverous/jeeves-server-core` 0.8.0, `@karmaniverous/jeeves-server-mcp` 0.3.0, `@karmaniverous/jeeves-server-sdk` 0.5.0 and the OpenClaw plugin 0.19.0 (dependency updates only), and every package moves to `@karmaniverous/jeeves` `^0.14.0`.

## New: apps that connect without a key

With `authorizationServer.enabled` ([Setup](./setup.md#authorization-server-apps-that-connect-without-a-key)):

- **Connecting.** An app (claude.ai, ChatGPT, Claude Code, …) gets only the `/mcp` address. `/mcp` answers it `401` with a `WWW-Authenticate: Bearer resource_metadata="…"` challenge; the app reads the discovery documents (`/.well-known/oauth-protected-resource/mcp`, `/.well-known/oauth-authorization-server`), sends the insider to `/oauth2/authorize`, where they sign in as usual and choose a permission level on a consent page, and exchanges the code at `/oauth2/token` (authorization code with PKCE, refresh tokens that rotate on every use). `/oauth2/revoke` ends a grant with either of its tokens.
- **Permission levels.** `read` (see files), `write` (also create and change files, including overwriting them) and `destructive` (also delete and move files), each including the ones before it: the `kind` every catalog entry declares. An app's access is the insider's scopes, within the MCP fence, within its level; an entry beyond the level answers `403 SERVER_FORBIDDEN` naming the missing permission. The MCP tool list is the same for every caller. An MCP key keeps all three levels.
- **Which apps.** The release ships a list of known clients (`KNOWN_CLIENTS`); `authorizationServer.clients.allow` adds others, `clients.known: false` drops the list, and `clients.static` registers an app by hand. Every authorize request writes `OAuth client allowed: …` or `OAuth client refused: …` to the service log, so refused client IDs can be collected ([Deployment](./deployment.md#admitting-a-client)).
- **Connected apps.** The MCP page lists the apps an insider connected (the `grants` entry, `GET /api/grants`) and disconnects one after a confirmation (`grantRevoke`, `DELETE /api/grants/:id`). It also gives the claude.ai and ChatGPT steps and Claude Code's command without a key. **Revoke all sessions** now also ends every grant of the insider (or every insider's, for the server-wide cut-off), with the upload and download links its apps were given.
- **Events.** Four new kinds in the event log: `grant_issued`, `grant_revoked` (with its reason: `insider`, `client`, `sessions`, `replaced`, `reused`, `idle` or `insiderRemoved`), `grant_reused` (an authorization code used twice, or a refresh token replayed after its 30-second grace; either ends the grant) and `grant_refused` (`notAllowed`, `metadata` or `redirect`). No token, hash or code is logged.
- **OpenAPI.** `openapi.json` carries an `oauth2` authorization-code scheme (`/oauth2/authorize`, `/oauth2/token`, relative to the server; the three levels as scopes), offered beside `bearer` on every entry that accepts a bearer credential with the level its `kind` needs. It works only where the authorization server is enabled.
- **MCP clients.** The MCP instructions and guide (`@karmaniverous/jeeves-server-mcp` 0.3.0) tell a client that a `403` naming a missing permission means asking the user to reconnect with it, not retrying, and that `server_auth_status` reports `via`.

## New config

| Key | Default | Meaning |
| --- | --- | --- |
| `authorizationServer.enabled` | `false` | Run the authorization server. Requires `publicUrl` as an origin with no path, `auth.sessionSecret` and `grantDir` |
| `authorizationServer.grantDir` | — | Folder of the grant files; refused to every caller |
| `authorizationServer.accessTokenTtlSeconds` | `3600` | Access-token lifetime (60 to 86400) |
| `authorizationServer.grantIdleDays` | `30` | A grant expires this many days after its last refresh |
| `authorizationServer.clients.known` | `true` | Admit the release's `KNOWN_CLIENTS` |
| `authorizationServer.clients.allow` | `[]` | `client_id` URLs (or prefixes ending in `/`) added to `KNOWN_CLIENTS` |
| `authorizationServer.clients.static` | `[]` | Apps registered by hand |
| `mcp.allowedOrigins` | `'*'` | Browser origins `/mcp` accepts ([Changed replies](#changed-replies)) |

## Always there

With the authorization server off, these four additions are the only differences in what the server answers, beside the `oauth2` scheme `openapi.json` now describes, the MCP page's new sections (Connect without a key, Connected apps, empty until an app is connected), and the Revoke all sessions dialog's lines (connected apps are disconnected; of the download links, only those minted with an MCP key are untouched):

- `authStatus` gains `via` ([Changed replies](#changed-replies)).
- `/mcp` sends CORS headers without credentials (`Access-Control-Allow-Origin: *`, preflights answered `204`), so browser-based MCP clients can call it. No other route sends CORS headers.
- The `grants` and `grantRevoke` entries are registered: `grants` answers `[]` and `grantRevoke` `404`.
- `/mcp` accepts any `Origin` (`mcp.allowedOrigins` defaults to `'*'`): it takes only a bearer token and refuses the session cookie, so a hostile page has no credential to borrow.

## Enabling the authorization server

On an existing instance it is a manual change, made once 3.19.0 is installed:

1. Set `publicUrl` to the origin apps reach (`https://host[:port]`, no path) and make sure `auth.sessionSecret` is set.
2. Add `"authorizationServer": { "enabled": true, "grantDir": "<a folder of its own>" }`.
3. Make the reverse proxy pass `/oauth2/*`, `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource/mcp` and `OPTIONS` requests through unchanged ([Deployment](./deployment.md#the-authorization-server-behind-a-proxy)); a proxy that forwards every path, as the guide's Caddy and nginx examples do, needs nothing.
4. Restart, then connect an app. If it is refused as `notAllowed`, add its `client_id` (from the error page or the service log) to `authorizationServer.clients.allow`.

## Changed replies

With the authorization server off (the default), these recorded replies change, and only by what they add.

### The config reply gains `mcp.allowedOrigins`

`mcp.allowedOrigins` (default `'*'`: any browser origin may call `/mcp`, which takes only a bearer token) appears beside the other `mcp` settings in every reply that carries the config:

- **`config session`**: `GET /config`.
- **`configApply unknown key`**: `POST /config/apply`, in the `config` it answers.
- **`configApply valid patch (temp config)`**: the same.

To narrow it, list hostnames as browsers send them: lower case and punycode, with no scheme, port or path (`app.example`, `xn--bcher-kva.example`, `[::1]`); an extension id exactly as its origin spells it; or `<scheme>://*` for an extension scheme such as `moz-extension://*`. An entry that could never match an `Origin`, such as `https://app.example`, `app.example:8443`, `*.example` or `file://*`, fails config validation.

### `authStatus` gains `via`

`via` names the kind of credential that identified the caller (`session`, `machineKey`, `loginSeedKey`, `mcpKey` or `grant`; for a grant, `client` and `permission` too). A reply with no identity, or for a share key, has none:

- **`authStatus session`**: `"via": "session"`.
- **`authStatus scoped session`**: the same.
- **`authStatus machine key`**: `"via": "machineKey"`.
