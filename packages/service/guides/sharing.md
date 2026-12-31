---
title: 'Insiders, Outsiders & Sharing'
---

# Insiders, Outsiders & Sharing

Jeeves Server has a clear access model built around two roles: **insiders** and **outsiders**. Understanding the difference is key to using sharing effectively.

## Insiders

An insider is an **authenticated user** on the server. Depending on their configuration, they may have full access or be scoped to specific paths. Within their scope, they can navigate directories, view files, and generate share links for others.

### Who is an insider?

Anyone listed in the `insiders` map in your config:

```json
{
  "alice@example.com": {},
  "bob@example.com": { "scopes": ["/d/projects/**"] }
}
```

### How insiders authenticate

Depends on which auth modes are active:

- **Google OAuth** (`'google'` mode) — Insider logs in with Google. The server checks their email against the `insiders` map. On first login, a key seed is auto-generated and persisted to `config.json`.
- **Email magic link** (`'email'` mode) — Insider enters their email on the sign-in page and is redirected to a verification page. If the email matches an insider, the server sends an email containing a one-time code and a clickable magic link. The user enters the code on the verification page (which decrypts a stateless token client-side) or clicks the magic link directly. Either path sets a session cookie identical to Google OAuth. On first login, a key seed is auto-generated.
- **Key auth** (`'keys'` mode) — Insider uses a derived URL key (`?k=<insider-key>`). The key is derived from a configured seed via HMAC-SHA256.

### What insiders can do

- Browse all drives and directories (within their scopes)
- View rendered Markdown, code, SVG, Mermaid diagrams, and images
- Switch between Rendered and Raw views
- Export files as PDF, DOCX, ZIP, or tar
- Copy insider links (for other insiders)
- Generate outsider links (for external sharing)
- Rotate their share key (invalidating all their outsider links)
- Revoke all their sessions (signing out every other browser and rotating their MCP key)

### Scoped insiders

Scopes restrict which paths an insider can access. Three formats are supported:

**Allow-only** (string array — backward compatible):

```json
{
  "contractor@example.com": {
    "scopes": ["/d/projects/client-x/**"]
  }
}
```

**Allow with deny** (broad access with cutouts):

```json
{
  "team-member@example.com": {
    "scopes": {
      "allow": ["/d/**"],
      "deny": ["/d/secrets/**", "/d/.private/**"]
    }
  }
}
```

**Deny-only** (everything except exclusions):

```json
{
  "almost-full@example.com": {
    "scopes": {
      "deny": ["/d/hr/**", "/d/finance/**"]
    }
  }
}
```

**Semantics:**

- A path must match at least one allow rule **and** not match any deny rule
- Omitting `allow` = implicit `['/**']` (allow everything)
- Omitting `deny` = no exclusions
- Patterns are [picomatch](https://github.com/micromatch/picomatch) globs: `*` matches within one path segment, `**` across segments. Use `/d/projects/client-x/**` to grant a whole tree; wildcard segments such as `/d/projects/client-*/**` are supported
- An entry of either list can carry a level, `{ "path": "/d/docs/**", "level": "read" }`, so that someone may read a folder and not change it (see [Setup → Levels](setup.md#levels))
- Omitting scopes entirely = **full access** (unchanged)

### How scopes are enforced

Scopes apply to every authenticated identity: Google-session insiders, insider keys, MCP keys, scoped machine keys, and share links minted by a scoped insider (which carry the issuer's scopes). A session or an insider key (`?k=` with a machine key's insider key) identifies the caller wherever it is used; its scopes are then checked against the path the request addresses.

- **Navigation** — directory listings (`/api/path/...`) and link info (`/api/link-info/...`) for a directory are allowed when the directory is in scope **or** is an ancestor of an allowed path, so a scoped insider can browse down to their scope from the root. Listings only show entries the insider can reach, and count only those (a listing's `total`, a subfolder's `itemCount`).
- **Content** — viewing, raw download, export, export-cache, diagram export, file writes (`PUT`/`POST /api/file/...`) and file metadata require the path itself to be in scope. Out-of-scope requests return **403** (`Path is outside your access scope`).
- **Levels** — each request needs the path at its own level: `read` to see, download or share, `write` to create or change, `destructive` to delete, move or rename. Where only a lower level is allowed, the 403 names the one that is missing. A share or download link needs `read` of its maker, an upload link `write`, checked again when it is used.
- **Drives** — `/api/drives` lists only roots the insider can navigate into.
- **Directory archives** — ZIP/tar export omits out-of-scope entries, and the `maxZipSizeMb` limit counts only in-scope content.
- **Share links** — `POST /api/share` refuses targets outside the sharer's scopes (403).
- **Insider routes** — search, sharing and `/api/resolve-path` take any identity, scoped or not, and check what they address: search shows only in-scope results, and `POST /api/share` and `/api/resolve-path` answer 403 for a path outside the caller's scopes. Share links never authenticate these routes.
- **Runner proxy** — `/api/runner/*` goes by the path `/runner`: every insider has it unless a `deny` directly in their own entry takes it away, altogether or from `write` (see [Setup → Runner and events](setup.md#runner-and-events)). A scoped machine key gets 403 (`SERVER_FORBIDDEN`), an unscoped one may use it.
- **OAuth** — `/api/oauth/start`, `/status` and `/token` reach past any path, so scopes can't limit them: a scoped machine key gets 403 (`SERVER_FORBIDDEN`). Sessions, scoped or not, and unscoped machine keys may use them.
- **jeeves-tools** — both files at `/jeeves-tools/<file>` need the path `/jeeves-tools` itself in scope ([below](#jeeves-tools)).
- **Admin routes** — `/config`, `/config/apply` and `/api/events` need an identity with no scopes at all (any scopes, even `/**`, get 403). `/status` is public, but only admins see event commands and the Chrome path.
- **Identity vs share key** — an identity requesting an out-of-scope path still gets access if the URL carries a valid share key for it (the key's access then applies, as an outsider) or a signed link to an export of it (which downloads what its maker may read); otherwise 403. An MCP key never falls back this way.
- **Deny rules follow links** — a `deny` (or explicit deny) also applies to the path a request resolves to, so a doubled separator or a symbolic link or junction inside a root can't reach a denied file; `allow` rules are matched on the path as requested, so a link inside an allowed folder works as before.
- **PlantUML** — scopes don't reach PlantUML includes: a diagram a scoped insider renders can include any file the server can read (a known limitation, GHSA-hchf). An MCP key's renders, and `renderDiagram`, include no local file at all. See [Exports → PlantUML includes and MCP keys](exports.md#plantuml-includes-and-mcp-keys).
- **MCP keys** — an MCP key carries the insider's scopes and nothing else, and so does an app the insider connected; every rule above applies to them. See [MCP keys](#mcp-keys).

---

## Outsiders

An outsider is someone viewing a **specific file or directory** via a share link. They can see exactly what was shared — nothing more.

### What outsiders can do

- View the shared file (rendered Markdown, code, images, etc.)
- Download the file (raw, PDF, or DOCX)
- Navigate within a shared directory (if a directory link was shared): breadcrumbs, directory entries and links inside rendered documents to files under the shared directory keep the share link's key (and expiry), so they open and still work when copied

### What outsiders cannot do

- Browse to other files or directories
- See the drive listing or parent directories
- Generate their own share links
- Rotate keys

---

## How Sharing Works

### The key model

Every insider has a **seed** — a secret string (either configured manually or auto-generated on Google login). From this seed, the server derives two types of keys:

| Key type | Derivation | Grants |
| --- | --- | --- |
| **Insider key** | `HMAC-SHA256(seed, "insider")` | Full browsing access (within scopes) |
| **Outsider key** | `HMAC-SHA256(seed, normalized_path)` | Access to one specific path |
| **Expiring outsider key** | `HMAC-SHA256(seed, path + "\|" + expiry)` | Access to one path, until expiry |

All keys are truncated to 32 hex characters. Verification uses timing-safe comparison.

### Generating a share link

In the header of any file or directory view, insiders see sharing controls:

1. **Link dropdown** (🔗) — Copy a share link
2. **Expiry selector** — Choose how long the link is valid: never, 1 hour, 1 day, 1 week, 1 month, or 1 year

The generated URL includes the outsider key as a `?k=` parameter and (if expiring) an `&exp=` parameter with the expiration timestamp.

**Example insider link:**

```
https://jeeves.example.com/browse/d/docs/design.md?k=a1b2c3d4...
```

**Example outsider link (expiring):**

```
https://jeeves.example.com/browse/d/docs/design.md?k=e5f6a7b8...&exp=1771340000000
```

### Directory sharing

When you share a directory link, the outsider can:

- See the directory listing
- Navigate into subdirectories
- View any file within that directory tree

The server checks the outsider key against the requested path **and all ancestor paths**, so a key generated for `/d/docs/` also grants access to `/d/docs/report.md` and `/d/docs/specs/api.md`.

This applies to every directory share made without a depth or `dirs`: links from the UI, `POST /api/share`, and `POST /api/util/share-for` (the plugin's `server_share` with an insider audience). A directory shared **with** a depth or `dirs` is a deep share instead (see below).

The UI only makes plain directory shares: for a directory, the link menu hides the depth and `dirs` controls. Make a deep directory share through `POST /api/share` (with `depth` or `dirs`) or the plugin's `server_share`.

### Deep shares (depth and dirs)

A share with a **depth** lets the outsider follow links from the shared document, up to that many hops. Each link the server renders for the outsider carries its own key, bound to that one target (`k`, plus `d`, `dirs`, `s` and any `exp`). A deep share key opens exactly the path it was issued for and nothing else.

- A link to another document is one hop.
- A link to a **directory** is followed only if the share allows directories (`dirs`). Directories are recognised on the server, whether or not the link ends in `/`.
- A directory reached this way shows only its **immediate entries**. Opening an entry is another hop: each entry in the listing carries its own link, and once the depth is used up entries are shown as plain text.
- Subdirectories in such a listing are directory hops too, so they need `dirs` as well.
- The sharer's own scopes are checked against every path the outsider opens, at [all its addresses](setup.md#roots-inside-a-root).

### Raw links for shared files

A share key works on every content route for its path, so swapping `/browse/` for `/api/raw/` in a file's share URL, keeping the whole query string, gives a working raw link. This holds for deep file shares too: the deep key still opens only that one file. `POST /api/share` reports `isDirectory` in its response, and the plugin's `server_share` returns `rawUrl` for file shares (plain or deep) and no `rawUrl` for directory shares.

Add `download=1` beside the share parameters (`/api/raw/<path>?download=1&k=…`) to make the link download the file, with its name, instead of opening it in the browser. `download` is not part of the credential: links in a deep-shared page that carry it keep it when the page rewrites their credentials, and the SDK's `withShareCredential` keeps it too.

### Link expiration

- **"Never"** links work until the insider rotates their key
- **Timed** links expire at the specified time — after that, the key is cryptographically invalid
- Expiry is embedded in the key derivation itself, not stored server-side — there's nothing to clean up

### Key rotation and session revocation

The 🔑 button in the header opens the key menu, with two items, each confirmed in a dialog.

**Rotate share key** rotates the insider's key seed (`POST /api/rotate-key`). This:

- **Invalidates all outsider links** that insider has ever generated (MCP download links to files included, but not a link to an export or to [jeeves-tools](#jeeves-tools) made with an MCP key: a new MCP key ends that one)
- **Generates a new insider key** for the insider
- Leaves the insider's sessions and MCP key alone
- Is **irreversible** — old links cannot be restored

Use rotation when you need to revoke all shared links at once (e.g., a contractor's access ended, a link was shared too broadly).

**Revoke all sessions** (`POST /api/revoke-sessions`) ends every browser session of the insider, on every device, and rotates their MCP key if they have one, so connected MCP clients stop working until they get the new key. The browser that clicked stays signed in with a fresh session. Share links and machine keys are untouched: if links may have leaked too (a stolen session can create them), rotate the share key as well. Use it when a device or session may be in someone else's hands. Once it is done, the dialog says so and points to the Connect page, where the new MCP key is.

Insiders with no scopes also choose **Just for me** (the default) or **All insiders**: every insider's sessions end and every existing MCP key is rotated (none is created), so everyone signs in again and each insider collects a new MCP key; share links and machine keys (the plugin's included) still work. All insiders asks you to type the host name of the server's `publicUrl` to confirm. The server enforces both rules: only a browser session may revoke, and only an insider with no scopes may revoke for all.

Sessions are stateless signed cookies, so revocation works by a cut-off time: from 3.17 each session cookie records when it was issued, and one issued before the insider's `sessionsValidFrom` or the server-wide `auth.sessionsValidFrom` is refused. A cookie from before 3.17 counts as issued 30 days before it expires. Revoking writes the cut-off (and the new MCP seeds) to the config file in one locked write and reloads the running config at once; if the write fails, the request answers 500 (409 while another config write holds the lock), sets no cookie and logs nothing; the file is unchanged, unless only the reload of the running config failed, in which case the revocation takes effect at the next restart. The events `insider_sessions_revoked` (with `target`) and `mcp_key_rotated` (one per key; `email` names the insider when another insider rotated it) go to the event log. The insider can't undo a revocation, but an operator can remove the cut-off from the config file. `auth.sessionSecret` is never changed by the UI.

---

## Machine Keys

In addition to insider-generated keys, the server supports **named machine keys** for programmatic access:

```json
{
  "keys": {
    "primary": "random-seed-string",
    "webhook-notion": { "key": "another-seed", "scopes": ["/event"] },
    "_internal": "internal-seed"
  }
}
```

Machine keys follow the same derivation model:

- The **insider key** derived from an unscoped machine seed grants full access
- Machine seeds can also generate **outsider keys** for specific paths
- **Scoped** machine keys (like `webhook-notion` above) can only access matching paths
- A machine key is sent as `k` in the URL. Only the [jeeves-tools](#jeeves-tools) download also takes it as a bearer token

### The `_internal` key

Reserved for server-side operations. Puppeteer uses this key when rendering PDFs and DOCX files (it loads the page in headless Chrome and needs to authenticate). Although unscoped, it is never an admin: `/config`, `/config/apply` and `/api/events` refuse it (`403 SERVER_FORBIDDEN`). It must be unscoped — the schema enforces this.

### jeeves-tools

An instance can offer `@karmaniverous/jeeves-tools` and the Claude plugin `jeeves-admin` that carries it ([Offering jeeves-tools](./claude-plugin.md#offering-jeeves-tools), 3.22). One path decides who gets both files: `/jeeves-tools`. No folder is behind it, and it shows in no listing. **Anyone whose scopes allow it gets them, whatever they use**: a browser session, a machine key, an MCP key or a connected app.

| Scopes | Gets jeeves-tools |
| --- | --- |
| none | yes |
| `allow` with `/jeeves-tools/**` (or `/jeeves-tools`) | yes, and nothing else by it |
| `allow` without it | no |
| only a `deny` list, for other paths | **yes**, since everything not denied is allowed |
| `deny` with `/jeeves-tools/**` | no |

`/jeeves-tools/*` doesn't match the path itself, so it gives no access. To let in someone who already has `scopes`, add the pattern to the entry's own `allow`. Someone without scopes has it already: giving them an `allow` would take everything else away.

The `_internal` key and share links never open it. The expiring link the Connect page and `server_download_link` make does. That link acts as whoever made it: it ends at its expiry (`files.downloadLinkTtlMinutes`), when its maker loses access, and with the maker's credential: **Rotate share key** or **Revoke all sessions** for one made in the browser, a new MCP key or **Revoke all sessions** for one made with it, any of a browser link's and the end of the connection for a connected app's, and a new seed for a machine key's.

### MCP keys

An insider can also hold an **MCP key**, derived from a separate MCP seed (`mcpSeed` in the insider entry) and sent by MCP clients as `Authorization: Bearer <key>`. It identifies that insider, with the insider's scopes, and signs its download links to files with the insider's login seed, so rotating or revoking it never breaks the insider's share links. A link to an export or to [jeeves-tools](#jeeves-tools) made with it ends with it. It is accepted only on the MCP tool routes, the downloads (`/api/raw`, `/api/export`, `/api/mermaid-export` and `/api/plantuml-export`), the upload route (`PUT /api/upload/*`) and the [jeeves-tools](#jeeves-tools) download, and it is never an admin.

[Downloading without a browser](exports.md#without-a-browser) shows both ways to use it for downloads: as a bearer token, or to make a signed address.

The downloads also take the key in the `X-Jeeves-Event-Key` header, when the request has no other credential. Before 3.23, cloud environments were set up to add that header to every request their sessions make to the instance. **Whoever uses such an environment can download what the key's insider may read,** and plugins from a 3.23 server no longer need it: once everyone has those, [remove it](./migrating-to-3.23.md#cloud-environments-remove-the-key-and-the-two-variables). Without it, a session downloads with a signed link (`server_download_link`).

**Over MCP a person reaches what their own scopes allow, to read and to edit** (3.22). The server adds no limit of its own, so an instance can be managed without being on it:

- An **unscoped insider's** MCP key reaches everything the roots hold: the server's config file, `oauth.credentialDir`, the authorization server's grant folder, the caches and the log folder included, when a root holds them.
- A **scoped insider's** MCP key reaches exactly the files that person reaches in the browser. If their scopes cover such a file, so does their key.
- An **app** an insider connected has the same reach, within its level (`read`, `write` or `destructive`). `read` limits what the app does through this server, not what it could learn: an unscoped insider's read-only app can read the config, and the secrets in it are enough to get full access. The approval page says so to an unscoped insider.

What still limits it is each person's scopes. Give full access (no scopes) to administrators only. To keep MCP away from a folder, give the person scopes that leave it out, with a `deny` (a `deny` also holds for every link that leads there); that makes them a scoped insider in the browser too:

```json
{
  "insiders": {
    "pat@example.com": {
      "scopes": { "deny": ["/c/ProgramData/**"] }
    }
  }
}
```

Before 3.22 a built-in block and the `mcp.scopes` setting limited every MCP key further. Both are gone: see [Migrating to 3.22](./migrating-to-3.22.md#mcp-access-follows-each-persons-scopes).

### The server's own files

Some paths nobody can create, copy, move, rename or delete through the server, in the browser or over MCP, whatever their scopes (`403 SERVER_FORBIDDEN`): the config file, its lock folder `<config>.lock` and the lock's `<config>.lock.takeover` guard (whoever made either would block key rotation and revocation), the export and diagram caches, the folder jeeves-tools is offered from (`<queue>.claude-admin`), people's transcript settings (`<queue>.sharing.json`), the authorization server's grant folder, a root itself and any `.git` folder. This is a safeguard, not an access rule: reading these files, and editing the content of an existing one, follows scopes like any other file.

---

## Access Decision Flow

When a request arrives, the server determines access as follows (a bearer header is decided on its own, before any cookie or URL key):

![Access Decision Flow](../../../diagrams/out/access-decision-flow.png)

### Insider vs outsider UI

The server renders different UI based on access mode:

| Feature                  | Insider      | Outsider           |
| ------------------------ | ------------ | ------------------ |
| Drive/directory browsing | ✅           | Only shared path   |
| File viewing             | ✅           | ✅                 |
| PDF/DOCX export          | ✅           | ✅                 |
| Share link generation    | ✅           | ❌                 |
| Key rotation             | ✅           | ❌                 |
| Session revocation       | ✅           | ❌                 |
| Download dropdown        | Full options | File download only |

---

## Security Notes

- **All keys are derived** — seeds are never exposed in URLs. Even if someone captures an outsider key, they can't derive the insider key or access other paths.
- **Timing-safe comparison** — key verification uses constant-time comparison to prevent timing attacks.
- **No server-side link storage** — outsider keys are computed on-the-fly from the seed + path (+ optional expiry). There's no database of active links to breach.
- **Path traversal is rejected** — content paths containing a `..` segment (either `/` or `\` separated) are refused with 400 before any key or scope check.
- **Scopes are enforced at verification time** — even if a valid key is presented, it's rejected if the path doesn't match the key's scopes.
- **HTTPS recommended** — keys are in URL parameters. Use HTTPS in production to prevent interception.
