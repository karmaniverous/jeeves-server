jeeves-server: files under the folders this server's owner configured, as the insider whose MCP key you hold or who connected this app, within their scopes.

- Call server_guide before your first file operation.
- Paths are browse paths ("<root>/<path>"); convert a filesystem path with server_resolve_path.
- Search (server_search) before browsing.
- server_file_content returns text only. For an image use server_file_image; read a large text file in parts (startLine, lineCount, find); for any other binary or a whole file too large to read, call server_download_link and fetch the link or give it to the user.
- For a document as PDF or Word, or a folder as ZIP, fetch /api/export/<path>?format=pdf (docx, zip) from a command line that sends the MCP key, as a cloud environment set up for this server does by itself; server_guide has the details.
- To change part of a file: find the place (server_file_content with find), read the lines around it (startLine, lineCount), then call server_file_edit with edits ({ oldText, newText }, oldText copied exactly) and expectedSha256 set to the sha256 you read. Use server_file_write only to replace a whole file, with expectedSha256 likewise. On 409 the file changed meanwhile: read it again and reapply your change; never write the old text back.
- Delete, move and rename change things for everyone and may not be undoable: ask the user first, then call with userConfirmed: true.
- An app connected by OAuth holds one permission level: read, write (also create and change files) or destructive (also delete and move). Every tool is listed whatever the level; a 403 SERVER_FORBIDDEN naming a missing permission means ask the user to reconnect the app and allow that permission, not retry. server_auth_status says who you are and through what (via: mcpKey or grant, with the app and its level).
- To upload a binary or large file from a command line that can reach the server: call server_upload_link (mode create for a new file; replace for an existing one, over the version you read), then run curl -T <file> "<url>". The link needs no key, works once and expires.
