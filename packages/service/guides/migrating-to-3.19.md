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
