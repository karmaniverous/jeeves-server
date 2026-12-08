---
title: Migrating to 3.19
---

# Migrating to 3.19

<!-- Row S1b of the 3.19.0 spec holds only the replies that change; row S3 writes the rest of this guide. -->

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
