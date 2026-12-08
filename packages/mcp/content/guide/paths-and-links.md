## Paths and links

Every tool's `path` is a browse path, `{root}/{path}`: `J:\domains\readme.md` → `j/domains/readme.md` (drop the colon, lowercase the drive, forward slashes). One leading `/` is accepted, as the server's own replies write paths (`/j/domains/readme.md`); a path that still starts with `/` is `400 SERVER_INVALID_PATH`. An empty segment (`j//domains`) is read as none, except by the file and folder tools (create, copy, move, rename, delete), which answer it `400 SERVER_INVALID_PATH`. Convert a filesystem path with `server_resolve_path`.

- `<server>/browse/<path>` is the page people open: give them that link, and they sign in themselves.
- A download link (`server_download_link`) works without signing in, until it expires. Rotating the MCP key or revoking sessions doesn't end one minted with an MCP key (only the insider's **Rotate share key** does); one minted by an app connected by OAuth also ends when its grant does (the app disconnected, or the insider's sessions revoked). Hand one only to someone who may have the file.
- An upload link (`server_upload_link`) also works without signing in: it writes one path, once, until it expires (15 minutes by default). Rotating the MCP key or revoking sessions ends it, and it is checked against the insider's scopes again when used. Anyone holding it can make that one upload, so use it yourself rather than handing it on.
- Your MCP key works only as `Authorization: Bearer <key>`. Never put it in a URL or give it to anyone.
