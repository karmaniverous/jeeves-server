---
title: 'Setup & Configuration'
---

# Setup & Configuration

## Prerequisites

- **Node.js** ≥ 24.22.2 (the floor for every Jeeves component: the built-in SQLite in Node 24.16.0-24.18.0 left WAL files un-checkpointed)
- **Chrome or Chromium** — required for PDF export (Puppeteer uses it headlessly)

## Installation

```bash
npm install -g --allow-scripts=@karmaniverous/jeeves-server @karmaniverous/jeeves-server
```

The package's install script downloads the PlantUML jar it pins (1.2026.10, which also writes PDF) for local diagram rendering. npm 12 runs that script only with `--allow-scripts`: see [Deployment → Install scripts](deployment.md#install-scripts).

## Configuration

Jeeves Server uses **JSON-only** configuration. Config files follow the path convention `<configDir>/jeeves-server/config.json`.

```bash
# Generate a starter config
jeeves-server init --config /path/to/config-dir

# Or specify an explicit path
jeeves-server start --config /path/to/jeeves-server/config.json
```

Legacy paths (`jeeves-server.config.json`) are auto-migrated to the new convention on first use.

### Config structure (JSON)

```json
{
  "port": 1934,
  "chromePath": "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "auth": {
    "modes": ["keys", "google", "email"],
    "google": {
      "clientId": "your-google-client-id",
      "clientSecret": "your-google-client-secret"
    },
    "sessionSecret": "random-session-signing-secret",
    "email": {
      "smtpUrl": "smtps://user:pass@smtp.example.com:465",
      "fromAddress": "login@example.com"
    }
  },
  "branding": {
    "name": "My Docs Server",
    "emoji": "📚"
  },
  "scopes": {
    "restricted": {
      "allow": ["/d/projects/**"],
      "deny": ["/d/projects/secret/**"]
    }
  },
  "insiders": {
    "alice@example.com": {},
    "contractor@example.com": { "scopes": "restricted" }
  },
  "keys": {
    "_internal": "random-hex-seed-for-pdf-export",
    "_plugin": "random-hex-seed-for-openclaw-plugin",
    "primary": "random-hex-seed-for-api-access",
    "webhook-notion": {
      "key": "random-hex-seed",
      "scopes": ["/event"]
    }
  },
  "publicUrl": "https://docs.example.com",
  "eventQueue": "/var/state/jeeves-server/event-queue.jsonl",
  "eventQueueConcurrency": 3,
  "events": {}
}
```

### Logging

Optional logging configuration. Matches the pattern used by jeeves-watcher and jeeves-meta.

```json
{
  "logging": {
    "level": "debug",
    "file": "/var/log/jeeves-server/server.log",
    "rotation": { "maxSize": "10m", "maxFiles": 14 }
  }
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `level` | string | `info` | Pino log level: `trace`, `debug`, `info`, `warn`, `error`, `fatal` |
| `file` | string | — | Log file path. When omitted, logs go to stdout. |
| `rotation` | object or `false` | on | Rotation of `file`: a new file each day, and at `maxSize`. Leave it out for the defaults below; `false` writes one file that is never rotated. |
| `rotation.maxSize` | number or string | `10m` | Start a new file when the current one reaches this size: bytes, or a string with a `k`, `m` or `g` suffix (binary units) |
| `rotation.maxFiles` | number | `14` | The most files kept besides the current one; older ones are deleted |

The entire `logging` block is optional. When absent, the server uses pino's default (`info` level, stdout).

**The names of rotated files.** With rotation on, every file, the current one included, is named after `file` with the date and a number: for `server.log`, `server.2026-12-27.1.log`. Nothing is written to `server.log` itself, so follow the newest file. Old files are deleted when a new one starts, those of earlier runs included. The defaults keep at most about 150 MB.

**The folder.** Give the log a folder the server can create files in. Where it can't, the server goes on writing one plain `file`, never rotated, and says so on stderr at start.

**A log from before rotation.** Earlier versions wrote everything to `file` and never trimmed it. The server leaves that file as it is: once it has restarted on a version that rotates, delete or archive it by hand.

**Another program rotates the log.** Set `rotation` to `false` when logrotate or a similar tool already rotates `file`, or both will.

> **Not hot-reloadable.** Logging config is set when the Fastify server is constructed. Changes require `jeeves-server service restart`.

### Public URL

When the server is behind a reverse proxy (Caddy, nginx), set `publicUrl` so API responses include full public URLs:

```json
{
  "publicUrl": "https://docs.example.com"
}
```

The OpenClaw plugin reads this value from the server config to rewrite tool response URLs. If not set, URLs use the local API address.

`publicUrl` is also the origin for every absolute URL the server builds itself: emailed login links, `share-for` links, the Google and generic OAuth `redirect_uri`, and the session cookie's `secure` flag (secure when `publicUrl` is https). Request headers (`Host`, `X-Forwarded-Host`, `X-Forwarded-Proto`) are **not** trusted for this by default, because anyone who can reach the server directly can set them.

**`publicUrl` is required** when email login (`auth.modes` includes `"email"`), Google login (`"google"`) or OAuth credential management (`oauth`) is configured, unless `trustProxyHeaders` is `true`. Without it the config fails validation and the server won't start; the error names `publicUrl`.

The instance generates and serves its Claude plugin only when `publicUrl` is set, as an `https` URL with no query or fragment: the plugin's name and its MCP server come from it ([The Claude plugin](./claude-plugin.md)).

Without `publicUrl` in a config that doesn't need it (key-only access):

- `share-for` returns relative URLs;
- the session cookie is not marked secure.

**`trustProxyHeaders`** (default `false`): when `publicUrl` is unset, derive the origin from `X-Forwarded-Proto` / `X-Forwarded-Host` / `Host` instead. Enable it only when every request reaches the server through a reverse proxy that sets or overwrites those headers. Setting `publicUrl` is preferred.

```json
{
  "trustProxyHeaders": true
}
```

### Authorization server (apps that connect without a key)

`authorizationServer` makes the server an OAuth 2.1 authorization server for its MCP endpoint, so claude.ai and ChatGPT connectors, Claude Code without a key and other OAuth-capable MCP clients connect to `/mcp` as the insider who signs in, each at the permission level the insider allows (`read`, `write` or `destructive`). It is off by default; with it off nothing behaves differently ([Migrating to 3.19](./migrating-to-3.19.md)).

```json
{
  "publicUrl": "https://docs.example.com",
  "auth": { "sessionSecret": "${JEEVES_SESSION_SECRET}" },
  "authorizationServer": {
    "enabled": true,
    "grantDir": "/var/state/jeeves-server/grants"
  }
}
```

Enabling it requires `publicUrl` as an origin with no path (`https://host[:port]`, the address apps reach), `auth.sessionSecret` and `grantDir`; the config fails validation otherwise. `grantDir` holds one file per connected app (a _grant_); no caller can reach it through the server, sessions included. The reverse proxy must pass the OAuth routes through ([Deployment](./deployment.md#the-authorization-server-behind-a-proxy)).

**Which apps may connect.** An app names itself by a `client_id` URL that serves its metadata (a Client ID Metadata Document). The release ships a list of known clients (`KNOWN_CLIENTS` in `@karmaniverous/jeeves-server-core`: claude.ai, Claude Code, ChatGPT, Codex CLI, VS Code, GitHub Copilot, Cursor, Zed, Goose and others, each checked against the document it publishes), and an instance admits those plus its own `clients.allow`:

- `clients.allow` **adds** to the known clients: list the `client_id` URLs of other apps you trust. An entry whose path ends with `/` is a prefix (`https://apps.example/oauth/` admits every `client_id` under that path on that host); any other entry matches only the identical URL. Entries are compared as parsed URLs, so `https://claude.ai/oauth/` never matches `https://claude.ai.evil.example/oauth/…`. An entry must be an `https` URL with a path and no query, fragment or user info; a bare origin fails validation.
- `clients.known: false` drops the known clients, leaving only `clients.allow` and `clients.static`.
- `clients.static` registers an app by hand: `{ "clientId", "name", "redirectUris" }`, its redirect URIs matched exactly. The consent page says it is configured on this server.

An app that isn't admitted is refused before the server fetches anything, with a page naming its `client_id` and a line in the service log; [Deployment](./deployment.md#admitting-a-client) shows how to collect those IDs. Taking an app out of the allowed set (a later release, `clients.known: false`, or its entry removed) refuses it at its next refresh; its grant stays until the insider disconnects it or it expires.

A grant expires `grantIdleDays` (default 30) after its last refresh, with no absolute limit; access tokens live `accessTokenTtlSeconds` (default 3600) and are kept in memory only, so a restart makes every app refresh.

### Event queue storage

By default the event queue is stored inside the npm install directory, which is fragile across upgrades. Set `eventQueue` to a stable path:

```json
{
  "eventQueue": "/var/state/jeeves-server/event-queue.jsonl",
  "eventQueueConcurrency": 3
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `mcp.maxImageBytes` | number | `5242880` (5 MiB) | Largest image returned to MCP clients; at most 5 MiB |
| `mcp.maxTextBytes` | number | `1048576` (1 MiB) | Largest file returned as text to MCP clients; at most 5 MiB |
| `mcp.allowedOrigins` | `'*'` or string[] | `'*'` | Browser origins `/mcp` accepts: `'*'` (any; `/mcp` takes only a bearer token), or hostnames as browsers send them (lower case, punycode; no scheme, port or path), extension ids as their origins spell them, and `<scheme>://*` for an extension scheme. An entry no `Origin` can match fails validation |
| ~~`mcp.scopes`~~ | — | — | **Retired in v3.22.0.** Ignored: over MCP a person reaches what their own scopes allow (see [Sharing → MCP keys](sharing.md#mcp-keys)). Delete it; until then the server warns at start, on the Connect page (to insiders without scopes) and in `config validate` |
| `files.createBase64MaxBytes` | number | `1048576` (1 MiB) | Largest decoded `contentBase64` of a file create; at most 1 MiB |
| `files.uploadMaxMb` | number | `50` | Largest upload (MiB); at most 100 |
| `files.copyMaxMb` | number | `maxZipSizeMb` | Largest total size of a copy or cross-drive move (MiB) |
| `files.downloadLinkTtlMinutes` | number | `60` | Expiry of a download link (minutes); at most 1440 |
| `files.uploadLinkTtlMinutes` | number | `15` | Expiry of an upload link (minutes); at most 60 |
| `files.textMaxMb` | number | `32` | Largest text file that can be edited with `fileEdit`, read in parts or searched with `find` (MiB); at most 128. A larger file answers 413: download it, and upload a replacement |
| `diagrams.render.timeoutMs` | number | `30000` | Time limit of one `renderDiagram` render, and the longest any diagram render waits for a render slot; at most 60000 |
| `diagrams.render.maxSourceBytes` | number | `262144` (256 KiB) | Largest diagram source to render; at most 1 MiB |
| `diagrams.render.maxConcurrent` | number | `4` | Local diagram renders (mermaid-cli, PlantUML jar) running at once, shared by every caller and path (`renderDiagram`, page views, exports); at most 16; read at startup |
| `consumers.<consumerId>` | object | — | A consumer plugin's slice, written by `jeeves install` (jeeves 0.13). A slice's string `key` is an unscoped machine key named by the consumer id (`jeeves-server-openclaw` for the OpenClaw plugin); the fields its `$secrets` lists are redacted by `GET /config`. A consumer id with a `key` can't also be a name under `keys`, `_internal` or `_plugin`; the slice's `key` is redacted whether or not `$secrets` names it |
| `browse.sortCacheSeconds` | number | `30` | How long a folder's list sorted by size or date is cached |
| `raw.trustedPaths` | string[] | — (none) | Globs on browse paths, written and matched as scopes are (`/j/apps/my-app/**`; case-insensitive, so a case variant of a listed folder is trusted too; exclusions with `!` are refused): HTML, XHTML, SVG and XML under them are served by `/api/raw` without `Content-Security-Policy: sandbox`, so a static app served from the corpus runs its script. **Whoever can write under a listed path (or a case variant of it, on a case-sensitive file system) can publish script on the server's origin**, which runs as whoever opens it; list only paths whose writers you trust that far (write access stays governed by scopes). A file is trusted only when the file it names on disk is under a root and matches there too, so a link out of the folder gains nothing. The diagram routes' SVG stays sandboxed |
| `claude.description` | string | — | What the corpus holds, at most 600 characters, written into the instance's Claude plugin ([The Claude plugin](./claude-plugin.md)). Left out, the plugin says a generic line naming the instance |
| `claude.orientationFile` | string | — | Absolute path of a Markdown file served as `server_guide`'s **This instance** section (and the end of `/mcp`'s skill resource), read on every call; a missing or unreadable file leaves the section out, with a warning in the log |
| `claude.privacyPolicyUrl` | string | — | Written into the instance plugin's manifest |
| `claude.jeevesDir` | string | — | Absolute path of the `@karmaniverous/jeeves` package whose skills the plugin carries, instead of the one installed beside the service |
| `claude.pluginDir` | string | — | Absolute path of the `@karmaniverous/jeeves-server-claude` package to load, instead of the one installed beside the service |
| `claude.toolsDir` | string | — | Absolute path of the `@karmaniverous/jeeves-tools` package to offer with the `jeeves-admin` plugin, instead of the one installed beside the service. With neither, nothing is offered ([Offering jeeves-tools](./claude-plugin.md#offering-jeeves-tools)) |
| `claude.transcriptRoot` | string | — | Browse path of the transcript drain's root (for example `/j/domains/claude`), for the dashboard's link to each insider's transcripts. Check who can read that folder: [Transcripts and records](./claude-plugin.md#transcripts-and-records) |
| `eventQueue` | string | `{installDir}/logs/event-queue.jsonl` | Absolute path to the durable event queue file. The cursor file is created alongside as `eventQueue + '.cursor'`. |
| `eventQueueConcurrency` | number | `3` | Maximum concurrent event queue entries per batch. |

See the [Event Gateway](event-gateway.md) guide for details on queue processing.

### Environment variable substitution

String values in the config support `${VAR_NAME}` substitution from `process.env`:

```json
{
  "auth": {
    "google": {
      "clientId": "${GOOGLE_CLIENT_ID}",
      "clientSecret": "${GOOGLE_CLIENT_SECRET}"
    }
  }
}
```

### Validating your config

```bash
jeeves-server config validate [--config <path>]
```

This loads and validates the config against the Zod schema, reporting any errors. Use `config [jsonpath]` to query the fully resolved configuration:

```bash
jeeves-server config                        # Full resolved config
jeeves-server config '$.port'               # Query specific field
jeeves-server config '$.auth.modes'         # Nested query
```

### Platform-specific settings

**Windows** — drives are auto-discovered; no `roots` config needed:

```json
{ "chromePath": "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" }
```

**Linux** — configure filesystem roots for the file browser:

```json
{
  "chromePath": "/usr/bin/chromium-browser",
  "roots": {
    "home": "/home",
    "projects": "/opt/projects"
  }
}
```

On Windows, `roots` is ignored. On Linux, if omitted, it defaults to `{ "root": "/" }`. Every root keeps its id in URLs, the default one too: `/home/me/a.md` is `/browse/root/home/me/a.md`. Paths written in Markdown documents become links only when they exist under a root, mapped the same way (with the example above, `/opt/projects/x.md` links to `/browse/projects/x.md`).

#### Roots inside a root

A root may be a folder of another root. That gives each group of people a short way in, without showing them the rest:

```json
{
  "roots": {
    "app": "/opt/app",
    "content": "/opt/app/content",
    "dev": "/opt/app/dev"
  },
  "insiders": {
    "admin@example.com": {},
    "reader@example.com": { "allow": ["/content/**"] },
    "developer@example.com": { "allow": ["/content/**", "/dev/**"] }
  }
}
```

The administrator sees `app`, the reader `content`, and the developer `content` and `dev`.

- **Who sees which root.** People see the roots their scopes name. Someone who can open all of a root doesn't also see the roots inside it: they find them there as folders. (A root stays listed if a folder on the way to it is denied to them, or is a symbolic link.) So whoever has no scopes sees only the outermost roots.
- **One file, several addresses.** `/app/content/a.md` and `/content/a.md` are the same file, and access is decided for the file. Whoever may open it at one address can open it at every one, so a link that the administrator copies works for the reader too, with breadcrumbs that start at `content`.
- **A `deny` holds at every address.** With `"deny": ["/app/content/private/**"]`, `/content/private` is refused as well. An entry's own `allow` for the one address doesn't lift a `deny` written for the other.
- **Symbolic links** give no access: a link opens only for someone who may open the place where the link itself is, and not if a `deny` covers what it leads to. For a root whose own folder is a link, name the folder it leads to if it lies inside another root.
- **`raw.trustedPaths`** has to list a page at each of its addresses, or its scripts don't run.

### Changing the config

A change takes effect at once, however it is made, except for [the settings that need a restart](#what-needs-a-restart):

- **`POST /config/apply`** (or `jeeves-server config apply`) checks the change, writes it and loads it. Its reply names, in `restartRequired`, each setting that now waits for a restart.
- **The file routes and their MCP tools** (writing, editing or replacing the config file through the server, by scope) write the file under its lock and load it. A whole-file write must name the version it replaces (`expectedSha256`), so an older copy can't bring back keys rotated since. When the file as written isn't valid, it is still written and the reply says so: `config: { loaded: false, error }`.
- **By hand on the host**, or by any other program: the server looks at the file about once a second and loads a change within a couple of seconds.

A file that can't be loaded (not JSON, or refused by validation) leaves the running server on its earlier settings. The reason is in the log and, for insiders without scopes, on the **Connect** page until the file is repaired. Repair it soon: meanwhile a key rotation or a session revocation can fail, and the server wouldn't start again. Values from environment variables (`${VAR}`) are those the server started with.

### What needs a restart

These settings are read only when the server starts. A change to one is loaded with the rest, but the server goes on with the earlier value (except where the table says otherwise) until `jeeves-server service restart`:

| Setting | What waits |
| --- | --- |
| `port` | The port it listens on |
| `logging.level` | The log level |
| `logging.file` | Where the log goes |
| `logging.rotation` | When a new log file starts, and how many are kept |
| `diagramCachePath` | The folder of cached diagrams |
| `exportCachePath` | The folder of cached exports |
| `eventQueue` | The folders of the Claude plugins' builds, beside the queue. The queue and the event log themselves move at once. After the restart, delete the old `<queue>.claude` and `<queue>.claude-admin` by hand: the second holds jeeves-tools, and the server no longer guards or empties it |
| `diagrams.render.maxConcurrent` | How many diagrams render at once |
| `mcp.maxTextBytes` | The largest file an MCP client reads whole |
| `mcp.maxImageBytes` | The largest image an MCP client is sent |
| `mcp.allowedOrigins` | The browser origins `/mcp` accepts |
| `files.createBase64MaxBytes` | The size of a request `/mcp` takes, set from it. The limit itself changes at once |
| `auth.email.smtpUrl` | The mail server, also when email sign-in is turned on for the first time |
| `authorizationServer` | Turning it on for the first time, or another `grantDir`, which turns it off, connected apps included, until the restart. Turning it off, and its other settings, take effect at once |
| `claude.jeevesDir` | The folder the general skills are read from |
| `claude.pluginDir` | The folder the plugin package is loaded from |
| `claude.toolsDir` | The folder jeeves-tools is read from |

An updated `@karmaniverous/jeeves`, `@karmaniverous/jeeves-server-claude` or `@karmaniverous/jeeves-tools` package takes a restart too ([The Claude plugin](./claude-plugin.md#updating)).

### Config persistence

The config file is loaded at startup and validated against the Zod schema. The server writes back to `config.json` when an insider's key seed is auto-generated on first login (Google OAuth or email magic link), when an insider rotates their key, when an insider creates or rotates their MCP key on the Connect page (`mcpSeed`), when an insider revokes sessions (`sessionsValidFrom` and new MCP seeds, see [Sharing → Key rotation and session revocation](sharing.md#key-rotation-and-session-revocation)), and on `POST /config/apply`. Each write is made under the config file's lock, checked as start-up would check it, written atomically, and followed by a reload of the running config. A write that fails is an error, never a warning: key rotation and session revocation answer 500, and a first sign-in whose key can't be saved fails. While one write holds the lock, another (a rotation, a revocation, an MCP key created or rotated, a first sign-in, `POST /config/apply`, or a write to the file through the file routes or MCP) answers 409 `SERVER_CONFLICT` and changes nothing.

---

## Authentication Modes

Jeeves Server supports three authentication methods, configured via `auth.modes`:

```json
{
  "auth": {
    "modes": ["email", "google", "keys"]
  }
}
```

You can enable any combination. The order matters — modes are checked in the order listed.

### Google OAuth (`"google"`)

**Best for:** Teams where insiders log in via browser.

Users authenticate with their Google account. The server checks their email against the `insiders` map to determine access.

**Requirements when enabled:**

- `auth.google.clientId` and `auth.google.clientSecret` — from [Google Cloud Console](https://console.cloud.google.com/apis/credentials)
- `auth.sessionSecret` — a random string for signing session cookies
- At least one entry in `insiders`

**Google Cloud setup:**

1. Create a project (or use an existing one)
2. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**
3. Application type: **Web application**
4. Authorized redirect URI: `{public origin}/auth/callback`, e.g. `https://your-domain.com/auth/callback`
5. Copy the client ID and client secret into your config

**Two callbacks, two features.** `GET /auth/callback` is Google sign-in to the portal (`auth.google`); register it in the Google OAuth client above. `GET /oauth/callback` belongs only to the generic OAuth2 credential flow (`oauth.providers`, used by tools that store provider tokens); register it in each provider's client, never in the Google sign-in client. The public origin is `publicUrl` (or, without it, the origin trusted proxy headers give when `trustProxyHeaders` is `true`). At startup the server logs the exact URI for each feature that is on, and `GET /status` reports them as `health.auth.googleRedirectUri` and `health.auth.oauthRedirectUri`:

```text
Google sign-in redirect URI (register in the Google OAuth client): https://your-domain.com/auth/callback
OAuth provider redirect URI (provider clients only, not Google sign-in): https://your-domain.com/oauth/callback
```

**When Google sign-in is refused.** A Google account that isn't in `insiders`, or whose email Google hasn't verified, gets a `403` page in the server's branding instead of an error: it names the Google account used and why it was refused, links **Sign in with a different Google account** (Google's account chooser, back to the same page afterwards), links the email sign-in when `email` is in `auth.modes`, and says who to ask for access. Set that with `auth.accessContact` (free text, e.g. `"Jane Doe <jane@example.com>"`; an email in it becomes a `mailto:` link); without it the page says to ask the administrator of the server (`branding.name`). A client that asks for JSON (`Accept: application/json`) gets `403` with code `SERVER_SIGN_IN_REJECTED` instead. Each refusal is logged at `warn` with the email and reason (`not_insider` or `unverified`).

### Key-Based Auth (`"keys"`)

**Best for:** Headless access, bot integrations, simple setups without Google.

Users authenticate by appending `?k=<value>` to any URL. The server derives keys from configured seeds using HMAC-SHA256.

**Requirements when enabled:**

- At least one entry in `keys`

**How keys work:** You configure a **seed** (a random secret string). The server derives the actual key from it via HMAC. You never put the derived key in the config — only the seed. To get the derived key:

```bash
curl -H "X-API-Key: <seed>" https://your-domain.com/insider-key
```

### Email Magic Link (`"email"`)

**Best for:** Teams where insiders don't use Google Workspace, or any setup where passwordless email login is preferred.

Users enter their email on the sign-in page. If the email matches a configured insider, the server sends a login link via SMTP. Clicking the link sets a session cookie — identical to Google OAuth sessions.

**Requirements when enabled:**

- `auth.email.smtpUrl` — SMTP connection string (e.g. `smtps://user:pass@smtp.example.com:465`)
- `auth.email.fromAddress` — Sender email address (e.g. `login@jeeves.id`)
- `auth.sessionSecret` — a random string for signing session cookies (shared with Google auth)
- At least one entry in `insiders`

**How it works:**

1. User enters their email on the sign-in page.
2. If the email matches a configured insider, the server generates a self-validating signed token (HMAC-SHA256, stateless) and an 8-character OTP code.
3. The signed token is encrypted with AES-256-GCM using the OTP as the key.
4. The user's browser is redirected to a verification page containing the encrypted blob in the URL.
5. The server sends an email containing both the OTP code and a clickable magic link.
6. The user either enters the OTP code on the verification page (which decrypts the token client-side) or clicks the magic link directly.

**Security notes:**

- The `POST /api/auth/magic` endpoint always returns 200 OK with a `verifyUrl` regardless of whether the email matches an insider (prevents email enumeration — invalid emails receive a fake encrypted blob)
- Tokens are fully stateless (self-validating signed tokens with HMAC-SHA256) — no server-side storage
- Tokens expire after 10 minutes
- OTP alphabet is 32 lowercase alphanumeric characters with ambiguous characters (0, 1, o, l) excluded

### Both Modes Together

When multiple modes are active, browser users log in with Google or email magic link, and bots/scripts use `?k=` for stateless access. All methods work on every endpoint.

| Scenario | Recommended |
| --- | --- |
| Team of humans with Google Workspace | `["google"]` |
| Team without Google Workspace | `["email"]` |
| Bot/script access only | `["keys"]` |
| Humans + bots on the same server | `["google", "keys"]` or `["email", "keys"]` |
| Maximum flexibility (all login methods) | `["email", "google", "keys"]` |
| Quick local setup, no credentials | `["keys"]` |

---

## Named Access Scopes

Define reusable scope policies at the top level, then reference them by name from insiders, keys, or the outsider policy:

```json
{
  "scopes": {
    "engineering": {
      "allow": ["/d/repos/**", "/d/docs/**"],
      "deny": ["/d/docs/hr/**"]
    },
    "readonly-projects": {
      "allow": [{ "path": "/d/projects/**", "level": "read" }]
    }
  },
  "insiders": {
    "dev@example.com": { "scopes": "engineering" },
    "contractor@example.com": {
      "scopes": "readonly-projects",
      "deny": ["/d/projects/secret/**"]
    }
  }
}
```

Named scopes are **atomic** — composition happens at the point of use. An insider or key referencing a named scope can add extra `allow` and `deny` patterns that merge on top of the named scope's rules. An `allow` in the entry itself wins over what its named scopes deny, so a wide one there can open what a scope was meant to close.

Scopes can also be specified inline (without named references) using the same formats as before:

```json
{ "scopes": ["/d/projects/**"] }
{ "scopes": { "allow": ["/d/**"], "deny": ["/d/secrets/**"] } }
```

**Names and paths don't mix in one list.** `["engineering", "/d/x/**"]` is refused when the config is read (3.24), and the message shows the object to write instead. Until then the paths of such a list were dropped without a message. Use one object with everything in it. The entry's own `allow` works too, but it wins over what the named scopes deny (above).

### Levels

Any entry of an `allow` or `deny` list can be an object with a `path` and a `level` instead of a path alone (3.24):

| Level         | Allows                                            |
| ------------- | ------------------------------------------------- |
| `read`        | Browse, read, search, download, share             |
| `write`       | Also create and change files and folders          |
| `destructive` | Also delete, move and rename, which is everything |

- **An `allow` gives its level and those before it.** `{ "path": "/d/docs/**", "level": "read" }` lets someone read the folder and not change it.
- **A `deny` takes its level and those after it.** `{ "path": "/d/docs/plan.md", "level": "write" }` leaves the file readable and keeps it from being changed.
- **An entry without a level** counts for everything, as before.

```json
{
  "insiders": {
    "client@example.com": {
      "scopes": {
        "allow": [
          { "path": "/d/projects/client-x/**", "level": "read" },
          "/d/projects/client-x/feedback/**"
        ]
      }
    }
  }
}
```

Copying a file needs `read` where it is and `write` where the copy goes. Moving one needs `destructive` where it is and `write` where it goes, and renaming needs `destructive` for both names. An app connected with a lower level than its person's scopes keeps to its own.

Someone with levels on everything still has scopes, so they are never an administrator: only an entry without any is.

**`read` on the config file is as strong as full access.** The file holds the secrets that all keys come from, so whoever can read it can act as anyone. Keep it out of every scope that is meant to be limited: `read` on `/**`, or on the folder with the config, covers it. `jeeves-server config validate` warns about an insider or key that may read the file and not change it.

### Runner and events

Two paths stand for a part of the server instead of a folder. Every insider has both, whatever their scopes, and only a `deny` **directly in their own entry**, beside `scopes`, takes them away. Inside `scopes` or a named scope it has no effect; `config validate` and the start-up log name such a `deny`.

```json
{
  "insiders": {
    "dev@example.com": {
      "scopes": "engineering",
      "deny": [{ "path": "/runner", "level": "write" }]
    }
  }
}
```

- **`/runner`** (3.24) is the Runner page. With the `deny` above someone sees the jobs and can't run, enable or disable one. `"deny": ["/runner"]` hides the page altogether. A wide `deny` such as `/**` in the entry itself closes it too. In a named scope a wide one doesn't, and nothing warns about it. Machine keys with scopes never reach the runner.
- **`/event`** takes Claude transcripts and records, and needs `write`. The rest is in [Transcripts and records](./claude-plugin.md#transcripts-and-records).

---

## Insiders

The `insiders` map defines **who** has full browsing access:

```json
{
  "insiders": {
    "alice@example.com": {},
    "contractor@example.com": { "scopes": "restricted" },
    "team@example.com": {
      "scopes": { "allow": ["/d/**"], "deny": ["/d/secrets/**"] }
    }
  }
}
```

See the [Insiders, Outsiders & Sharing](sharing.md) guide for the full access model.

---

## Keys

The `keys` map defines **named API keys** for machine and human access:

```json
{
  "keys": {
    "primary": "a-random-64-char-hex-string",
    "webhook-notion": {
      "key": "another-random-hex-string",
      "scopes": ["/event"]
    },
    "_internal": "seed-for-pdf-export",
    "_plugin": "seed-for-openclaw-plugin"
  }
}
```

**Generate seeds with:**

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Reserved keys

| Key | Purpose | Scopes |
| --- | --- | --- |
| `_internal` | Puppeteer uses this to authenticate when rendering PDFs/DOCX. **Required for export.** Never an admin (refused by `/config`). | Must be unscoped |
| `_plugin` | OpenClaw plugin authentication, as configured by 3.16. 3.17's `jeeves install` writes the plugin's key as the consumer slice `consumers.jeeves-server-openclaw.key` instead (an unscoped machine key named `jeeves-server-openclaw`); `_plugin` keeps working beside it or alone until 4.0.0. See [OpenClaw Integration](../../openclaw/guides/openclaw-integration.md). | Must be unscoped |

Both reserved keys are enforced unscoped by the Zod schema.

---

## Event Gateway

See the [Event Gateway](event-gateway.md) guide for full configuration and usage.

---

## Optional Integrations

### jeeves-watcher (Semantic Search)

The server proxies semantic search queries to [jeeves-watcher](https://github.com/karmaniverous/jeeves-watcher) and provides a search UI in the header, with filter facets and scope-aware result filtering. The watcher URL is resolved automatically via core service discovery (default port 1936).

The server calls the watcher through [`@karmaniverous/jeeves-watcher-sdk`](https://www.npmjs.com/package/@karmaniverous/jeeves-watcher-sdk), with a budget per call: `POST /render` 5 s (text files the watcher renders, e.g. JSON through a Handlebars template), `POST /search` 30 s and `GET /search/facets` 15 s (facets are cached for a minute). The watcher is an enhancer: if it is down, slow or answers an error, files show raw and the search routes answer `502`.

To override the default URL, configure it in `{configRoot}/jeeves-core/config.json`:

```json
{ "services": { "watcher": { "url": "http://custom-host:1936" } } }
```

### jeeves-runner (Process Dashboard)

The server proxies runner API calls for the process dashboard UI. The runner URL is resolved automatically via core service discovery (default port 1937).

To override the default URL, configure it in `{configRoot}/jeeves-core/config.json`:

```json
{ "services": { "runner": { "url": "http://custom-host:1937" } } }
```

### PlantUML

Mermaid is bundled as a direct dependency — no configuration needed. PlantUML uses a fallback pipeline:

1. **Local Java jar** (downloaded by the package's [install script](deployment.md#install-scripts)) — fastest, supports `!include` (local includes for every caller but MCP keys: see [Exports → PlantUML includes and MCP keys](exports.md#plantuml-includes-and-mcp-keys))
2. **Configured PlantUML servers** — private instances, tried in order
3. **Public community server** (`plantuml.com`) — always appended as last resort

```json
{
  "plantuml": {
    "jarPath": "/opt/plantuml/plantuml.jar",
    "javaPath": "/usr/bin/java",
    "servers": ["https://internal.plantuml.example.com/plantuml"]
  }
}
```

If `plantuml` is omitted entirely, the downloaded jar is used if there is one, then the community server.

---

## Instance Branding

Customize the server's appearance and email communications:

```json
{
  "branding": {
    "name": "My Company Docs",
    "emoji": "📚",
    "theme": {
      "light": {
        "primary": "#1a73e8",
        "background": "#ffffff"
      },
      "dark": {
        "primary": "#8ab4f8",
        "background": "#1a1a1a"
      }
    },
    "emailTemplate": "<p>{{branding.emoji}} Click <a href=\"{{{magicLink}}}\">here</a> to sign in to {{branding.name}}</p>"
  }
}
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | string | `"Jeeves Server"` | Instance display name — used in page title, navbar, and login emails |
| `emoji` | string | `"🎩"` | Home icon in the navbar |
| `theme` | object | — | CSS variable overrides under `light` and `dark` keys |
| `emailTemplate` | string | — | Handlebars template for magic link emails. Available variables: `{{{magicLink}}}`, `{{otpCode}}`, `{{branding.name}}`, `{{branding.emoji}}` |

The `theme` object maps CSS custom property names to values. Keys under `light` are injected into `:root`; keys under `dark` are injected into `.dark`. When omitted, the default Tailwind theme applies.

Branding is surfaced via the `/status` endpoint (no auth required) so the React client can apply it on load.

---

## Print Styles

Named print styles restyle PDF exports of the documents that ask for them ([Exporting](exports.md#print-styles)):

```json
{
  "printStyles": {
    "bca-brief": {
      "css": "/opt/jeeves/config/jeeves-server/print-styles/bca-brief.css",
      "page": { "format": "Letter", "margin": "14mm 14mm 16mm 14mm" },
      "headerTemplate": "/opt/jeeves/config/jeeves-server/print-styles/bca-brief.header.html",
      "footerTemplate": "/opt/jeeves/config/jeeves-server/print-styles/bca-brief.footer.html",
      "assets": "/opt/jeeves/config/jeeves-server/print-styles/assets"
    }
  }
}
```

A document selects the style in its front matter:

```yaml
---
jeeves:
  print: bca-brief
---
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `css` | string | _required_ | Absolute path to the stylesheet, added after the default print CSS |
| `page.format` | string | `A4` | Paper format: `Letter`, `Legal`, `Tabloid`, `Ledger`, `A0` to `A6` (any case). Not with `width`/`height` |
| `page.width`, `page.height` | string or number |  | Page size, both together: CSS lengths (`8.5in`) or pixels |
| `page.margin` | string | `1cm` | CSS margin shorthand, one to four lengths |
| `headerTemplate`, `footerTemplate` | string |  | Absolute paths to Chromium header/footer templates (HTML; `pageNumber`, `totalPages`, `date` and `title` classes are filled in) |
| `assets` | string |  | Absolute path to a directory whose files the CSS and templates may use |

- Style names are lower-case letters, digits and hyphens (`^[a-z0-9][a-z0-9-]*$`). Every path must be absolute; otherwise any location the server process can read will do. A `print-styles/` directory beside the server config is a convenient convention, not a requirement.
- **Assets** are inlined as `data:` URIs when the style is loaded: each `url(...)` in the CSS and each `src="..."` in the templates is resolved relative to `assets`, and inlined if it names a file inside that directory. A reference outside it, a missing file or a remote URL is removed and logged. A style larger than 5 MiB once inlined is refused (default styling, with an error in the log).
- For a running header with the document's title, or page numbers, use CSS page margin boxes in the stylesheet instead of templates: they can read the document's front matter and title ([Running headers and footers](exports.md#running-headers-and-footers)).
- Files are read when a document uses the style and reloaded when any of them (or the style's config) changes, so no restart is needed.
- An unregistered name in a document never fails the export: the PDF gets default styling and the server logs a warning.

---

## Config Reference

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `port` | number | `1934` | Server port |
| `chromePath` | string | _required_ | Path to Chrome/Chromium executable |
| `auth` | object | _required_ | Authentication configuration |
| `scopes` | object | `{}` | Named scope definitions ([Named Access Scopes](#named-access-scopes)); an entry of an `allow` or `deny` list is a path, or `{ path, level }` ([Levels](#levels)) |
| `insiders` | object | `{}` | Email → insider entry map |
| `keys` | object | `{}` | Named key entries |
| `events` | object | `{}` | Event gateway schemas |
| `eventTimeoutMs` | number | `30000` | Default event command timeout |
| `eventLogPurgeMs` | number | `2592000000` | Event log retention (default: 30 days) |
| `maxZipSizeMb` | number | `100` | Max directory size for ZIP export |
| `roots` | object | — | Linux filesystem roots (ignored on Windows) |
| ~~`watcherUrl`~~ | — | — | **Deprecated in v3.6.0.** Use core service discovery. |
| ~~`runnerUrl`~~ | — | — | **Deprecated in v3.6.0.** Use core service discovery. |
| ~~`host`~~ | — | — | **Deprecated in v3.6.0.** Use `getBindAddress()` via core. |
| ~~`metaUrl`~~ | — | — | **Deprecated in v3.6.0.** Use core service discovery. |
| `branding` | object | — | Instance branding (name, emoji, theme, email template) |
| `auth.email` | object | — | Email magic link config (required when modes includes `"email"`) |
| `auth.sessionsValidFrom` | string (ISO time) | — | Every session cookie issued before this time is refused |
| `insiders.<email>.sessionsValidFrom` | string (ISO time) | — | This insider's session cookies issued before this time are refused |
| `insiders.<email>.mcpSeed`, `.mcpKeyCreatedAt` | string | — | The insider's MCP seed and its creation time, written by the server; `GET /config` shows the seed as `[REDACTED]` |
| `auth.accessContact` | string | — | Who to ask for access, shown when Google sign-in is refused (an email in it becomes a `mailto:` link) |
| `plantuml` | object | — | PlantUML rendering config |
| `diagramCachePath` | string | `.diagram-cache` | Cached rendered diagram directory |
| `exportCachePath` | string | `.export-cache` | Cached PDF/DOCX export directory |
| `printStyles` | object | `{}` | Named PDF print styles ([Print Styles](#print-styles)) |
| `publicUrl` | string | — | Public base URL (e.g. `https://docs.example.com`). Origin for login links, share-for links, OAuth redirects and the cookie `secure` flag; API responses include full public URLs. **Required** with email, Google or OAuth login unless `trustProxyHeaders` is `true`. |
| `trustProxyHeaders` | boolean | `false` | Derive the public origin from forwarding/`Host` headers when `publicUrl` is unset. Only behind a proxy that sets those headers. |
| `watcherApiKey` | string | — | The key jeeves-watcher requires (its `api.apiKey`), sent as a bearer token on render, search and facets calls. Use `${VAR}` to keep it out of the file; `GET /config` shows `[REDACTED]`. |
| `eventQueue` | string | `{installDir}/logs/event-queue.jsonl` | Absolute path to the durable event queue file. Cursor file is `eventQueue + '.cursor'`. |
| `eventQueueConcurrency` | number | `3` | Maximum concurrent event queue entries per batch. |
| `outsiderPolicy` | scopes | — | Global outsider sharing constraints |
| `authorizationServer.enabled` | boolean | `false` | Run the authorization server, so apps connect to `/mcp` by OAuth ([Authorization server](#authorization-server-apps-that-connect-without-a-key)). Requires `grantDir`, `publicUrl` as an origin and `auth.sessionSecret` |
| `authorizationServer.grantDir` | string | — | Folder of the grant files (one per connected app); refused to every caller. Required when enabled |
| `authorizationServer.accessTokenTtlSeconds` | number | `3600` | Lifetime of an access token (seconds); 60 to 86400 |
| `authorizationServer.grantIdleDays` | number | `30` | Days after its last refresh that a grant expires; at least 1 |
| `authorizationServer.clients.known` | boolean | `true` | Admit the release's known clients (`KNOWN_CLIENTS`); `false` leaves only `clients.allow` and `clients.static` |
| `authorizationServer.clients.allow` | string[] | `[]` | `client_id` URLs (or prefixes ending in `/`) admitted **in addition to** `KNOWN_CLIENTS`; each an `https` URL with a path |
| `authorizationServer.clients.static` | object[] | `[]` | Apps registered by hand: `clientId`, `name`, `redirectUris` (matched exactly) |
| `oauth` | object | — | OAuth2 credential management (credential directory and named providers). A provider may set `defaultExpiresIn` (seconds): the lifetime of a token whose response has no `expires_in` (Salesforce), so it is refreshed in time |
| `go` | object | — | Shortlink redirects (`GET /go/:slug` → target URL) |
| `mermaidCliPath` | string | — | **Deprecated.** Mermaid is bundled; the property is ignored, and the server warns at start-up, on the Connect page (to insiders without scopes) and in `config validate`. |
