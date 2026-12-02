jeeves-server: files under the folders this server's owner configured, as the insider whose key you hold, within their scopes.

- Call server_guide before your first file operation.
- Paths are browse paths ("<root>/<path>"); convert a filesystem path with server_resolve_path.
- Search (server_search) before browsing.
- server_file_content returns text only. For an image use server_file_image; for any other binary or a file too large to read, call server_download_link and fetch the link or give it to the user.
- To edit a file: read it (server_file_content), change the text, then write all of it with server_file_write and expectedSha256 set to the sha256 you read. On 409 the file changed meanwhile: read it again and reapply your change; never write the old text back.
- Delete, move and rename change things for everyone and may not be undoable: ask the user first, then call with userConfirmed: true.
- To upload a large local file from a command line: curl -T <file> -H "Authorization: Bearer <your MCP key>" <server>/api/upload/<browse path>.
