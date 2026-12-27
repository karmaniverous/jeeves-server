---
title: Migrating to 3.23
---

# Migrating to 3.23

What changes for existing installations in jeeves-server 3.23.0.

## The log file is rotated

Until now the server wrote everything to `logging.file` and never trimmed it. It now starts a new file each day and at 10 MB, and keeps up to 14 besides the current one, with no change to your config. Without `logging.file` nothing changes.

- **The log has new file names.** For `server.log` they are `server.<date>.<n>.log`, such as `server.2026-12-27.1.log`. Point anything that follows `server.log` at the newest of them.
- **The old file stays.** The server no longer writes, trims or deletes it. Once the server has restarted, delete or archive it by hand.
- **Where another program already rotates the log, set `logging.rotation` to `false`,** before you upgrade. That includes every instance set up with jeeves-tools, whose logrotate rule covers the log: with both, compressed copies pile up that nothing deletes. Earlier versions ignore the setting.
- **The server must be able to create files in the log's folder.** Where it can't, it goes on writing the one file, and says so on stderr.

The settings are in [Setup & Configuration → Logging](./setup.md#logging).

## Changed replies

None.
