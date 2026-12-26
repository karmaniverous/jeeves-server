---
title: Migrating to 3.22
---

# Migrating to 3.22

What changes for existing callers, configs and documents in jeeves-server 3.22.0.

## MCP access follows each person's scopes

**Access over MCP widens as soon as you upgrade, with no change to your config.** Until now a built-in block kept every MCP key and connected app away from the server's config file and its lock, its caches and the authorization server's grant folder, and the `mcp.scopes` setting could keep them away from more. Both are gone. Over MCP a person now reaches exactly what their own scopes allow, to read and to edit, as in the browser, so an instance can be managed without being on it.

It widens for:

- every insider **without scopes**: their MCP key, and every app they connected, **read-only ones included**, reach everything the roots hold;
- every insider **with scopes that cover such files**, perhaps without meaning to;
- **everyone** on an instance that sets `mcp.scopes`.

The config file holds the secrets behind everyone's access (the session secret, each person's seeds, the machine keys, OAuth client secrets), and `oauth.credentialDir` holds refresh tokens. Whoever gets the config's secrets can sign in as anyone, and a malicious document that tricks an AI client can now reach them where the person can.

**Before you upgrade (operators):** look through each person's scopes in the config. Leave only administrators without scopes, and give everyone else scopes that leave out the config file, `oauth.credentialDir`, the log folder and other services' config. No setting of the instance brings the old limit back: to keep MCP away from a folder, give the person scopes that leave it out, which also makes them a scoped insider in the browser. See [Sharing → MCP keys](./sharing.md#mcp-keys).

**Everyone:** look through **Connected apps** on the Connect page, and disconnect any app that shouldn't reach everything you can.

**MCP keys and connected apps can also export** (`GET /api/export/*`, `/api/mermaid-export/*`, `/api/plantuml-export/*`): PDF and Word documents, ZIP and tar archives and diagrams, of what the person's scopes allow. These routes answered them `403 SERVER_FORBIDDEN`. The `read` level is enough.

**New: signed links to exports.** `downloadLink` (`server_download_link`) takes a `format` and answers a link to that export, folders as ZIP or tar included. A link without one downloads the file as before, and its key now opens only `/api/raw`: a script that put that key on another address gets `401`. [Downloading without a browser](./exports.md#without-a-browser) has every way to download.

**PDF and Word exports follow the scopes of whoever asks.** An image of a file on the server that the person's scopes leave out (for a share link, its creator's) is now left out of the export too.

**Shared cloud environments, check the key they hold.** A cloud environment set up for the Claude plugin adds an insider's MCP key to every request to the instance, in the `X-Jeeves-Event-Key` header. Until now only `/event` read that header. Now `/api/raw` and the exports take it too, when a request has no other credential, so a session in that environment can download **every file that insider may read**. Earlier versions of the plugin's guide asked for the key of an insider without scopes. Before you upgrade, replace it with the key of an insider whose scopes cover only what everyone who uses the environment may read. Your own environment, with your own key, needs no change.

What else changes with it:

- **`mcp.scopes` is retired.** A config that still sets it loads and starts as before, and the setting limits nobody. The server says so until you delete it: in the log at start, on the Connect page (to insiders without scopes only) and in `config validate`. Other retired settings a config still holds, such as `mermaidCliPath`, are now named in the same places.
- **The app approval page warns insiders without scopes** that even a read-only app can read the server's secrets.
- **Nobody can create, copy, move, rename or delete the config's lock folder** (`<config>.lock`, and the lock's `<config>.lock.takeover`) through the server: `403 SERVER_FORBIDDEN` for every caller, as for the config file itself, the caches, the grant folder, roots and `.git` folders. Whoever made that folder would block key rotation and revocation. Editing the config file's content follows scopes.
- **`claudeDashboard`** (`GET /api/claude`) carries `deprecatedSettings`, the retired settings the config still holds with why each is ignored, for insiders without scopes and only when there are any.

What stays: MCP keys and apps are never administrators (`/config`, `/config/apply`, the event log, revoking sessions and the runner are closed to them), an app keeps its permission level, and a PlantUML diagram rendered over MCP still includes no local file, since PlantUML knows no scopes.

## The MCP page is now the Connect page

The web UI's **MCP** page is now **Connect**, in the header, the account menu, its title and its breadcrumbs. It moves from `/mcp-key` to `/connect`, and its user guide from `/mcp-key/guide` to `/connect/guide`. The old addresses redirect to the new ones, so bookmarks and shared links keep working.

Nothing a client uses changes: the MCP endpoint is still `/mcp`, the key's API routes are still `/api/mcp-key` and `/api/mcp-key/rotate`, and every existing MCP key and client setting keeps working.

## Config changes load without a restart

Until now only `POST /config/apply` and the server's own writes (a key rotation, for one) were loaded at once. A config file edited on the host, or through the file routes, was not loaded until a restart or the next such write. Now:

- **A change made to the file by hand is loaded within a couple of seconds.** If a script or a habit relies on an edit waiting for the restart, make the edit when it may take effect.
- **Writing the config file through the server** (`fileWrite`, `fileEdit` or a replacing upload, from the browser or over MCP) loads it at once. The write takes the config's lock and answers `409 SERVER_CONFLICT` while another write holds it. `fileWrite` on this file now needs `expectedSha256` from every caller, not only MCP keys (`400 SERVER_INVALID_REQUEST` without it), so an older copy can't undo a key rotation made since it was read.
- **Saving a file in the web editor** sends the version that was opened, for every file: if somebody else changed the file since, nothing is written and the editor says so. Until now the later save won, and a failed save showed nothing. A config file saved there that can't be loaded keeps the editor open, with the reason.
- **A file that can't be loaded** changes nothing in the running server. The reply to such a write carries `config: { loaded: false, error }`, and the reason is in the log and, for insiders without scopes, on the Connect page (`configError` in `claudeDashboard`'s reply) until the file is repaired. Before upgrading, run `jeeves-server config validate`: a file broken since the last start would stop the next one.
- **`POST /config/apply` answers `restartRequired`**, the dotted paths of the settings that wait for a restart, when there are any. [Setup → What needs a restart](./setup.md#what-needs-a-restart) lists them all.

## New: offering jeeves-tools and the jeeves-admin plugin

An instance can now give the people who manage instances their tool, jeeves-tools, and `jeeves-admin`, the Claude plugin that carries it, from the Connect page. **It does so only once an operator installs `@karmaniverous/jeeves-tools` beside the service** (or names its folder in `claude.toolsDir`, a new setting) and restarts it. Without the package nothing changes.

**Before you install it on a host, check who would get it.** Anyone whose scopes allow the path `/jeeves-tools` gets it, whatever they use (browser, machine key, MCP key, connected app). That includes everyone without scopes, and **everyone whose scopes only deny other paths**.

1. Look through the insiders in the config, and add `/jeeves-tools/**` to the `deny` of those who shouldn't have it. Someone without scopes stops being an administrator as soon as they get a `deny`.
2. Look through the machine keys (`keys`) the same way: one without scopes has access, as it has to every file. A `deny` on such a key also closes the admin, runner and OAuth routes to it. `keys._plugin` and the `key` of an entry under `consumers` always have full access and can't be given scopes.
3. Check that nobody's scopes cover `<queue>.claude-admin`, the new folder beside the event queue that holds both files. File access to it follows scopes: someone whose scopes cover it can read both files, with or without access to `/jeeves-tools`, and can **replace** them, so that others install and run what they put there with their own AWS sign-in. Add its browse path with `/**` to the `deny` of everyone but administrators, such as `/<root>/<path>/event-queue.jsonl.claude-admin/**` (without the `/**` the files inside stay open), and do the same for `<queue>.claude`, the folder of the other two plugins.
4. If a root is named `jeeves-tools`, in any case, rename it: nothing is offered beside one.

[Offering jeeves-tools](./claude-plugin.md#offering-jeeves-tools) has the whole procedure, CI installs included.

What callers may notice:

- `GET /status` and `server_status` carry `claude.admin` (both versions) while it is offered, for everyone. That gives no access to the files.
- `claudeDashboard` carries `admin` for insiders with access to `/jeeves-tools`.
- `GET /jeeves-tools/<file>` is a new route. It is the only one that takes a machine key as a bearer token.
- `downloadLink` for a path under `jeeves-tools/` makes a link to one of the two files.

**Going back to a release before 3.22.0:** delete `<queue>.claude-admin` by hand. The older service doesn't.

## New: wide tables scroll inside their card

In the web UI, a Markdown table wider than its reading card now scrolls sideways inside the card instead of running past its border. PDF and Word exports are unchanged.

## New: running headers and footers in PDFs

A [print style](./exports.md#running-headers-and-footers) can now read the document's front matter, its title and whether it is one page, so its stylesheet can print a running header with the title and leave the page number off a one-page PDF. `jeeves.printTitle` in front matter gives the header a shorter title.

PDFs printed with a named style change in two ways, whether or not the style uses this: their Title (and Chromium's `title` class in a header or footer template) is the document's title instead of the web page's, and the blank last page is gone. PDFs without a named style and Word exports are unchanged. The configuration is too.

## Changed replies

Each is listed by the name of the test scenario that records it. Every other recorded reply is the one 3.21.0 sent.

- **`spa mcp page session`**: `GET /mcp-key` answers **302** to `/connect`, keeping the query, instead of serving the page.
- **`spa mcp guide session`**: `GET /mcp-key/guide` answers **302** to `/connect/guide`, the same way.
- **`config session`**: `GET /config` no longer carries `mcp.scopes` (it was `null` when unset).
- **`configApply unknown key`** and **`configApply valid patch (temp config)`**: the config that `POST /config/apply` answers no longer carries `mcp.scopes`, the same way.

While the config still holds a retired setting, both replies also carry `deprecatedSettings`: each setting's `key` and the `reason` it is ignored.
