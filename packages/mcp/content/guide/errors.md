## Errors

Every error is `{ statusCode, code?, error, message }`. Branch on `code`:

| Code | Status | Meaning |
| --- | --- | --- |
| `SERVER_UNAUTHORIZED` | 401 | No valid MCP key or access token (missing, wrong, expired or ended), or an upload link that is changed, expired or ended |
| `SERVER_OUT_OF_SCOPE` / `SERVER_FORBIDDEN` | 403 | Outside your scopes / not open to an MCP key or app, one of the server's own files, or beyond the permission the app was granted (the message names it: ask the user to reconnect with it, don't retry) |
| `SERVER_NOT_FOUND` | 404 | Nothing there (or a path under no root) |
| `SERVER_INVALID_PATH`, `SERVER_INVALID_REQUEST`, `FST_ERR_VALIDATION` | 400 | Bad path, bad value, field failed the schema |
| `SERVER_NOT_A_FILE` / `SERVER_NOT_A_DIRECTORY` | 400 | Wrong kind of path |
| `SERVER_CONFLICT` | 409 | The file changed since you read it, or the target already exists |
| `SERVER_TOO_LARGE` | 413 | Over a size limit: the message says which, and what to do instead |
| `SERVER_UNSUPPORTED_MEDIA` | 415 | Not text (`server_file_content`) or not an image (`server_file_image`) |
| `SERVER_CONFIRMATION_REQUIRED` | 428 | A destructive call without `userConfirmed: true` |
| `SERVER_INCOMPLETE` | 500 | A delete, or a move across drives, was only partly done: the message says what is left. Browse to see the state and tell the user; don't retry blindly |
| `SERVER_NOT_CONFIGURED` | 501 | The server can't do this as set up: no public URL (download and upload links), no PlantUML jar or Java (rendering PlantUML; with every render slot busy, a host without Java answers 502 once the time limit passes instead), or no file links on this system (copying or moving a tree that holds one) |
| `SERVER_EXPORT_FAILED` / `SERVER_WATCHER_UNAVAILABLE` | 502 | The diagram didn't render / search is down |
| `SERVER_CHROME_UNAVAILABLE` | 503 | No browser on the server to render Mermaid |

Any other 500, with no `code`, is masked; the detail is in the server log.
