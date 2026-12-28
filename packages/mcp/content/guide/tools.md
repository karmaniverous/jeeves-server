## Tools

| Tool | Purpose |
| --- | --- |
| `server_status` | Version, uptime and health of the server |
| `server_auth_status` | Who the server thinks you are: the insider behind your MCP key or app, and through what (`via`; an app's name and permission level) |
| `server_guide` | This guide |
| `server_drives` | The roots you can browse |
| `server_browse` | A folder's listing (sort, filter, `limit` and `cursor` for batches) or a file's metadata |
| `server_link_info` | Page, raw and download URLs and export formats of a path |
| `server_resolve_path` | Absolute filesystem path → browse path and page URL |
| `server_file_content` | A file's source text (never rendered): all of it, some lines (`startLine`, `lineCount`) or the lines that hold a text (`find`); its `links` when it is Markdown |
| `server_file_image` | An image (PNG, JPEG, GIF, WebP) as an image you can see |
| `server_download_link` | An expiring download link: one file as it is, or with `format` a document as PDF or Word, a folder as ZIP, a diagram as an image |
| `server_upload_link` | An expiring signed URL that uploads one file (new, or replacing the version you read) with `curl -T`, no key needed |
| `server_render_diagram` | Render Mermaid or PlantUML from a file or from source, as PNG (default) or SVG |
| `server_search` | Semantic search over the indexed files you may read |
| `server_search_facets` | The facets search can filter on |
| `server_file_write` | Replace the whole text of an existing file, over the version you read (`expectedSha256`) |
| `server_file_edit` | Change parts of an existing text file with find-and-replace edits, over the version you read (`expectedSha256`); answers a diff |
| `server_file_create` | Create a new file, empty, with text (`content`) or with small base64 bytes (`contentBase64`, up to the server's limit, 1 MiB at most) |
| `server_directory_create` | Create a new folder |
| `server_path_copy` | Copy a file or folder into a folder |
| `server_path_move` | Move a file or folder into a folder (needs `userConfirmed`) |
| `server_path_rename` | Rename a file or folder (needs `userConfirmed`) |
| `server_path_delete` | Delete a file or folder (needs `userConfirmed`) |
| `server_record` | File a record of what a conversation settled (decided, rejected, checked) under you; needs the write permission |
| `server_sharing` | Whether this session's transcript is kept here (`on`, `off`, or `ask` the user), and the setting for the session, the project or the user; turning it on needs `userConfirmed` |
| `server_transcript` | Send what was said in a conversation the user chose to save, only when a note of the Claude plugin asks you to |
