---
title: Migrating to 3.18
---

# Migrating to 3.18

jeeves-server 3.18.0 is additive: an existing caller, config or document keeps working unchanged, with two narrow exceptions: the server's own temporary files, which no request reaches any more, and a signed-in upload whose URL repeats `replace` or `expectedSha256` ([Changed replies](#changed-replies)). It is released together with `@karmaniverous/jeeves-server-core` 0.7.0, `@karmaniverous/jeeves-server-sdk` 0.4.0 and `@karmaniverous/jeeves-server-mcp` 0.2.0.

## New for MCP clients and API callers

- **Partial reads and search in a file.** `fileContent` (`GET /api/file/*`, the MCP tool `server_file_content`) takes `startLine` and `lineCount` to return only those lines, and `find` to list the lines that hold a literal text, 50 at a time. Each reply carries the `sha256` of the whole file. A request without these fields answers as it did.
- **`fileEdit`** (`POST /api/edit-file/*`, the MCP tool `server_file_edit`): ordered literal find-and-replace edits to a text file (at most 100 in one call; more answers `400 SERVER_INVALID_REQUEST`), all applied or none, over the version the caller read (`expectedSha256`), answered with a unified diff; `dryRun` previews. It logs `file_edited`.
- **`files.textMaxMb`** (default 32, at most 128): the largest text file these read whole. A larger one answers `413 SERVER_TOO_LARGE`.
- **Upload replace.** `fileUpload` (`PUT /api/upload/*`) takes `replace=1` to replace an existing file with the body, only over the version named by `If-Match: <sha256>` or `expectedSha256` in the query: without it `400`, stale `409`, nothing written. It logs `file_replaced` and answers `{ replaced, size, sha256 }`. Without `replace` the route never overwrites, as before, and ignores `If-Match`.
- **Upload links.** `uploadLink` (`POST /api/upload-link/*`, the MCP tool `server_upload_link`) answers an expiring signed URL that uploads one path with no key (`curl -T <file> "<url>"`), to create a new file or replace an existing one over a named version. It works once without stored state, expires after **`files.uploadLinkTtlMinutes`** (default 15, at most 60), is ended by rotating the key that signed it (an MCP key's links by Rotate MCP key or Revoke all sessions; a browser's by Rotate share key or Revoke all sessions) and checks the issuer's scopes and the MCP fence again when used. Two accepted gaps: a replace link works again if the file returns to the signed content before it expires, and a create link if the file is deleted. Agents whose command line can reach the server can use it; hosted chat sandboxes often can't. The MCP guide now uploads this way, never with the MCP key in a command. It logs `upload_link_issued`.

The MCP tool set grows from 20 to 22 tools; the OpenClaw plugin's tools are unchanged. Details: [API integration](./api-integration.md).

**SDK types.** `fileUpload`'s reply type is now the union of `{ created, size }` and `{ replaced, size, sha256 }`; code that reads `created` from it narrows first (`'created' in reply`). What the server sends for an upload without `replace` is unchanged.

## The write path

Every whole-file write the server makes now goes one way: the new content is written to a hidden temporary file beside the file (`.<name>.jeeves-tmp-<id>`, the name copies have used since 3.17 and jeeves-watcher already ignores), flushed to disk and renamed over the file. A write that fails part-way leaves the old content, where 3.17 could leave a truncated file. This covers `fileWrite` (`PUT /api/file/*`, the browser's undo and redo included), the editor's block edits (`POST /api/file/*`) and the server's own files (the config, the event log, the event queue cursor, OAuth credentials, the diagram registry, and the entries and indexes of the export and diagram caches). The diagram hash key (`hash-key` in the diagram cache) is the one file still written in place: it is created exclusively, so that of two servers starting at once only one makes the key, and a file there that is not a key is replaced. No route, field or status code changes.

What differs on disk, because the file is replaced by a rename and no longer rewritten in place:

- **Links.** A symbolic link or junction is followed and kept: the file it leads to is replaced. **Hard links to the file are broken**: the other names keep the old content.
- **Linux.** The file keeps its mode. Its owner becomes the server's user, unless the server runs as root.
- **Windows.** Permissions set on the file itself are lost (the new file inherits its folder's), and so are alternate data streams. A file another program holds open now answers `500` after about a second of retries, where the write in place often succeeded; close the file in the other program and write again.
- **Folder permission and name length.** The server needs permission to create and rename files in the file's folder, not only to write the file: a writable file in a folder the server can't write to was writable in 3.17 and answers `500` now. The temporary name is 25 characters longer than the file's, so a file whose name is within 25 bytes of the file system's limit (255) can't be written.
- **Identity.** The file is a new file after each write: its creation time and file id change, which tools that track files by id will notice.
- **Locks.** Writes to one file wait for each other by the file's real path, so a write through a link and a write to its target no longer run at once.
- **Leftovers.** A crash can leave a temporary file behind. The server removes those more than an hour old from a folder when it next writes there (at most once an hour per folder), and beside its own files when it starts, including what 3.17 could leave there: `.<name>.<hex>.tmp` beside the config, the event log and the queue cursor, `<provider>-<account>-oauth2.json.tmp` in `oauth.credentialDir` and `<hash>.json.<pid>.tmp` in the diagram registry. The sweep goes by name: don't keep files or folders of your own named `.<name>.jeeves-tmp-<hex>`. Others stay unindexed until then, and no request reaches one or lists it ([Temporary files are unreachable](#temporary-files-are-unreachable)). An MCP key can read or write neither name beside the config.

## Events

Four new kinds in the event log record a file write, each with the acting identity (`actor`), the file's browse path (`path`), the bytes written (`size`) and their hash (`sha256`), never the content or a diff:

- **`file_written`**: a `fileWrite`. The web UI's undo and redo are whole-file writes, so each now logs one.
- **`file_edited`**: a `fileEdit`, with `edits`, the number of edits it applied. A `dryRun` logs nothing.
- **`file_replaced`**: a `fileUpload` with `replace=1`, through an upload link or not. An upload that creates a file still logs `path_created`.
- **`file_block_edited`**: a block edit in the editor (edit, delete or insert a block, edit a table cell, toggle a checkbox). Expect more entries in the event log than 3.17 wrote; they are purged with the rest after `eventLogPurgeMs`.

A fifth, **`upload_link_issued`**, records an upload link with `actor`, `path`, its expiry (`exp`) and `mode` (`create` or `replace`), as `download_link_issued` records a download link. A link's use is logged as the upload it makes, with the issuer as `actor`.

An event log that can't be written (a full disk, the log held open by another program) no longer fails an operation that is already done. These four write events, and `path_created`, `path_copied`, `path_moved`, `path_renamed` and `path_deleted`, are logged after the change: in 3.17 a create, copy, move, rename or delete whose event could not be logged answered `500` although it had happened. Now the request answers as usual and the server's console says `[events] <kind> of <path> was not logged:` with the reason. Events logged before anything changes (a download or upload link, a key) still fail their request.

## Changed replies

Three groups of replies change. The first is recorded in the wire baseline (the replies 3.17.0 sent, which every other recorded request still gets) and is listed by the name of the test scenario that records it; the other two are not, because no recorded request repeats an upload field or names a temporary file.

### The config reply gains `files.textMaxMb` and `files.uploadLinkTtlMinutes`

Every reply that carries the whole config now has the new keys `files.textMaxMb` (32 unless you set it) and `files.uploadLinkTtlMinutes` (15 unless you set it) among the `files` limits, and is otherwise unchanged. A client that reads the fields it knows is not affected.

- **`config session`**: `GET /config`.
- **`configApply unknown key`**: `POST /config/apply`, in the `config` it answers.
- **`configApply valid patch (temp config)`**: the same.

### A repeated `replace` or `expectedSha256` on an upload

`fileUpload` reads two new query fields, `replace` and `expectedSha256`. Sent once, any value but `replace=1` is a create, as before. Sent twice in one URL, either is ambiguous and answers `400`: `SERVER_INVALID_REQUEST` (`?replace=0&replace=0`, or a repeated `expectedSha256` with `replace=1`), or `FST_ERR_VALIDATION` for a repeated `expectedSha256` without `replace=1`. 3.17 ignored both fields, so such a request created a new file (or answered `409` for an existing path). Send each at most once. (An upload link's URL with a repeated field is no link at all: `401`.)

### Temporary files are unreachable

A temporary file holds another file's new content while it is written, and for up to an hour after a crash, under a name (`.<name>.jeeves-tmp-<hex>`) that a scope rule written for that file doesn't match. In 3.17 only an MCP key was kept from the config's. From 3.18 the server answers as if these entries were not there, for every caller (a browser session, an insider or machine key, an MCP key, the OpenClaw plugin, a share link) and on every route. The name is matched in any letter case, and a path is also judged by what a link in it leads to.

- **As the path a request addresses: `404 SERVER_NOT_FOUND`.** Reading, writing, editing, rendering, exporting, linking to, sharing, resolving, deleting, copying, moving or renaming a path whose name, or the name of a folder on the way to it, is a temporary file's. In 3.17 these requests reached the file (`200`, or whatever the route answered for it). `linkInfo`, which answers `{ exists: false }` for a missing path, answers `404` here.
- **As the name of a new entry: `400 SERVER_INVALID_REQUEST`.** `fileCreate`, `fileUpload` and `directoryCreate` with such a name, and `pathCopy`, `pathMove` or `pathRename` to such a name, answer that the name is reserved and change nothing. In 3.17 they made the entry (`200`).
- **In listings: left out.** `browse` no longer lists or counts them (`entries`, `total`, `extensions`, a folder's `itemCount`); a folder archive (`export` with `zip` or `tar`) and its size check leave them out; `fileContent`'s `links` never names one; `search` never returns one; a page title is never taken from one.
- **Folder operations.** A folder copy skips them, so `copied` (and a `dryRun` preview's `entries` and `bytes`) no longer counts them. A folder move takes them along, and a folder delete still removes them with the folder.

Not affected: an entry a case-only rename parked (`.<name>.jeeves-tmp-keep-<id>`) is your own file or folder and stays reachable, so it can be renamed back by hand if the server stopped in the middle of that rename; and 3.17's temporary names (`.<name>.<hex>.tmp`), which the server made only beside its own files, stay as they were (fenced from MCP keys, removed at startup).

If you kept files or folders of your own under such a name, they are no longer reachable through the server (and the sweep removes them when it next runs in their folder): rename them on disk.
