---
title: Migrating to 3.18
---

# Migrating to 3.18

jeeves-server 3.18.0 is additive: an existing caller, config or document keeps working unchanged. It is released together with `@karmaniverous/jeeves-server-core` 0.7.0, `@karmaniverous/jeeves-server-sdk` 0.4.0 and `@karmaniverous/jeeves-server-mcp` 0.2.0.

## The write path

Every whole-file write the server makes now goes one way: the new content is written to a hidden temporary file beside the file (`.<name>.jeeves-tmp-<id>`, the name copies have used since 3.17 and jeeves-watcher already ignores), flushed to disk and renamed over the file. A write that fails part-way leaves the old content, where 3.17 could leave a truncated file. This covers `fileWrite` (`PUT /api/file/*`, the browser's undo and redo included), the editor's block edits (`POST /api/file/*`) and the server's own files (the config, the event log, the event queue cursor, OAuth credentials and the diagram registry). No route, field or status code changes.

What differs on disk, because the file is replaced by a rename and no longer rewritten in place:

- **Links.** A symbolic link or junction is followed and kept: the file it leads to is replaced. **Hard links to the file are broken**: the other names keep the old content.
- **Linux.** The file keeps its mode. Its owner becomes the server's user, unless the server runs as root.
- **Windows.** Permissions set on the file itself are lost (the new file inherits its folder's), and so are alternate data streams. A file another program holds open now answers `500` after about a second of retries, where the write in place often succeeded; close the file in the other program and write again.
- **Locks.** Writes to one file wait for each other by the file's real path, so a write through a link and a write to its target no longer run at once.
- **Leftovers.** A crash can leave a temporary file behind. The server removes those more than an hour old from a folder when it next writes there (at most once an hour per folder), and beside its own files when it starts, including the `.<name>.<hex>.tmp` files 3.17 could leave beside the config. Others stay hidden and unindexed until then. An MCP key can read or write neither name beside the config.

## Events

Two new kinds in the event log, each with the acting identity (`actor`), the file's browse path (`path`), the bytes written (`size`) and their hash (`sha256`), never the content:

- **`file_written`**: a `fileWrite`. The web UI's undo and redo are whole-file writes, so each now logs one.
- **`file_block_edited`**: a block edit in the editor (edit, delete or insert a block, edit a table cell, toggle a checkbox). Expect more entries in the event log than 3.17 wrote; they are purged with the rest after `eventLogPurgeMs`.

## Changed replies

None. Every reply a request got from 3.17.0 is the reply it gets from 3.18.0; the wire baseline, recorded from 3.17.0, holds for every recorded request. A reply that ever has to change is listed here by the name of the test scenario that records it.
