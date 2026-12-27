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

## Transcripts without a key

A person's Claude transcripts can now be sent under their own sign-in, with no MCP key in the plugin or the cloud environment. People are asked: in a new conversation or claude.ai project Claude asks whether to save it, unless the person has set it to always or never. The server's side is here: the MCP tool `server_sharing`, with which Claude asks whether a session is kept and passes on what the person chose, `POST /api/transcript-sharing` behind it, and `POST /api/transcript-pass`, where the plugin's hooks get a short-lived pass for one session. See [Event Gateway → Insider routes](./event-gateway.md#insider-routes).

- **Update jeeves-scripts-core on the host first,** to the release that knows transcripts sent with a pass. An older one refuses them after the server has taken them, and they are lost.
- **Existing setups keep working.** Transcripts sent with an MCP key are taken as before, unless the person turns sharing off.
- **People have a setting,** on the **Connect** page under **Your transcripts**: ask, always or never. Until they change it, it is ask, for everyone. `GET /api/claude` has it as `transcriptSharing`, and `PUT /api/transcript-setting` changes it, both for a browser session only.
- **Check who can read transcripts,** before you hand out the new plugin: many more people will save their conversations. See [Transcripts and records](./claude-plugin.md#transcripts-and-records).
- **It needs an HTTPS `publicUrl`** and the `claude-transcript` route the plugin already uses.
- **There is a new file beside the queue,** `<eventQueue>.sharing.json`, with people's settings and no transcript text. Back it up with the queue. Nobody can delete or move it through the server, but whoever's scopes reach the queue's folder can edit it, so keep that folder out of people's scopes.

## A `deny` on `/event` now stops insiders

Until now an insider's MCP key could send events, and `server_record` could file records, even when the insider's config entry said `"deny": ["/event"]`. That `deny` now counts: both are refused with `403 SERVER_OUT_OF_SCOPE`. Only a `deny` directly in the person's own entry does this. Everyone else may send, whatever their scopes.

Look for insiders with a `deny` that covers `/event`, such as `/event` itself or `/**`, before you upgrade.
