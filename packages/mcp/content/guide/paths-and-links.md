## Paths and links

Every tool's `path` is a browse path, `{root}/{path}`: `J:\domains\readme.md` → `j/domains/readme.md` (drop the colon, lowercase the drive, forward slashes). One leading `/` is accepted, as the server's own replies write paths (`/j/domains/readme.md`); a path that still starts with `/` is `400 SERVER_INVALID_PATH`. An empty segment (`j//domains`) is read as none, except by the file and folder tools (create, copy, move, rename, delete), which answer it `400 SERVER_INVALID_PATH`. Convert a filesystem path with `server_resolve_path`.

- `<server>/browse/<path>` is the page people open: give them that link, and they sign in themselves.
- A download link (`server_download_link`) is the only link that works without signing in, until it expires. Rotating the MCP key or revoking sessions doesn't end it (only the insider's **Rotate share key** does), so hand one only to someone who may have the file.
- Your MCP key works only as `Authorization: Bearer <key>`. Never put it in a URL or give it to anyone.
