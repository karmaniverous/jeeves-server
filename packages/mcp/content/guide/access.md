## Access

- You act as the insider whose MCP key you hold, through the tools above, the upload route and raw file URLs (`<server>/api/raw/<path>`, with the key as a bearer token). Other routes that need an identity (sharing, exports, settings, the runner) answer 403 `SERVER_FORBIDDEN` to an MCP key.
- You reach what the insider's scopes allow, further limited by the server's MCP fence: the owner's `mcp.scopes` and built-in protected paths (the server's config file with its lock and temporary files, and its caches), which no scope opens. A path outside them answers 403 `SERVER_OUT_OF_SCOPE` and is left out of listings and search.
- Browsing (`server_drives`, `server_browse`, `server_link_info`) shows a folder that is in scope or leads to one. Reading, rendering, download links, writes and organising need every path the call names to be in scope.
- The insider can end your key at any time (signing out everywhere rotates it). After that every tool that needs the key answers 401 `SERVER_UNAUTHORIZED`; `server_status` and `server_auth_status` need none, and `server_auth_status` then says you are not signed in.
