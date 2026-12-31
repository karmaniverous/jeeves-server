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

A person's Claude transcripts can now be sent under their own sign-in, with no MCP key in the plugin or the cloud environment. People are asked: in a new conversation or claude.ai project Claude asks whether to save it, unless the person has set it to always or never. The server's side is here: the MCP tool `server_sharing`, with which Claude asks whether a session is kept and passes on what the person chose, `POST /api/transcript-sharing` behind it, `POST /api/transcript-pass`, where the plugin's hooks get a short-lived pass for one session, and `POST /api/transcript` (the MCP tool `server_transcript`), with which Claude sends the conversation itself in the main chat of a claude.ai project while its network can't reach the server, and wherever the hooks fail to. See [Event Gateway → Insider routes](./event-gateway.md#insider-routes).

- **Update jeeves-scripts-core on the host first,** to the release that knows transcripts sent with a pass. An older one refuses them after the server has taken them, and they are lost.
- **Existing setups keep working.** Transcripts sent with an MCP key are taken as before, unless the person's setting is never, or that conversation is turned off. Nobody is asked for these, although their setting reads ask, and a project's setting doesn't stop them. That ends when they install the new plugin and the key is gone.
- **People have a setting,** on the **Connect** page under **Saving your conversations**: ask, always or never. Until they change it, it is ask, for everyone. `GET /api/claude` has it as `transcriptSharing`, and `PUT /api/transcript-setting` changes it, both for a browser session only.
- **Check who can read transcripts,** before you hand out the new plugin: many more people will save their conversations. See [Transcripts and records](./claude-plugin.md#transcripts-and-records).
- **It needs an HTTPS `publicUrl`** and the `claude-transcript` route the plugin already uses.
- **There is a new file beside the queue,** `<eventQueue>.sharing.json`, with people's settings and no transcript text. Back it up with the queue. Nobody can delete or move it through the server, but whoever's scopes reach the queue's folder can edit it, so keep that folder out of people's scopes.

### Cloud environments: remove the key and the two variables

Once this version is installed and people have the new plugins, a cloud environment needs nothing for transcripts but access to the instance's host. Not before: older plugins need the key, and so does any other instance used there that is older than 3.23. In a cloud session, `jeeves-cloud-setup` checks this with you.

1. Have everyone who uses the environment sign in to the instance's connector on claude.ai: without the key, the conversations of someone who isn't signed in are no longer saved, and nothing tells them. Tell them what changes, too. Claude will ask them from now on, and whoever wants no question chooses always or never on the **Connect** page first. `curl` on an `/api/raw/…` or `/api/export/…` address then needs a signed link, which Claude gets with `server_download_link` (`server_upload_link` for uploads).
2. Check that the environment's network access allows the instance's host.
3. Choose a time when no session runs there whose transcript must be complete: a running one may keep the variables, and what it sends is then refused.
4. Remove all three together: the network secret for that host (header `X-Jeeves-Event-Key`), `JEEVES_SHARE_TRANSCRIPTS` and `JEEVES_TRANSCRIPT_PROJECTS`. With the variables left alone, a session goes on sending the old way and is refused. Where a variable is there to save less, keep it, without the rest: `JEEVES_SHARE_TRANSCRIPTS=false` saves nothing there and asks nobody, and `JEEVES_TRANSCRIPT_PROJECTS` alone limits which folders Claude asks in.
5. Start a new session there, and one in a claude.ai project that uses the environment, as someone who didn't choose never. Where you kept a variable to save less, Claude asks and saves only where that variable allows it; everything else in this list still applies. Check that:
   - Claude asks, unless you chose always, when it may say nothing;
   - nothing says that sending failed, and the **Connect** page shows when your last transcript arrived;
   - your folder has the whole conversation, its first message included, each message once;
   - a signed link downloads with `curl`, and the same address without one is refused, which shows that the key is gone;
   - the environment's setup script and its other secrets and variables work as before.

If something fails, put all three back together: that restores the old way. When every environment is done and nothing else uses that MCP key, rotate it.

## The Connect page is a dashboard

What was one long page now has a tab for **Claude** and one for **Other AI clients (MCP)**. The plugin downloads and the setting for saving conversations are at the top of the first; your MCP key and the settings for each client are in the second. Connected apps, the instance's status and the tools stay beside both. The address is the same, `/connect`, but links to a heading inside the old page (`/connect#…`) now open the top.

The setup without transcripts, a connector added by hand with `jeeves-skills` alone, is no longer described. Whoever wants none of their conversations saved installs both plugins and chooses never. An existing setup of that kind goes on working.

## A `deny` on `/event` now stops insiders

Until now an insider's MCP key could send events, and `server_record` could file records, even when the insider's config entry said `"deny": ["/event"]`. That `deny` now counts: both are refused with `403 SERVER_OUT_OF_SCOPE`. Only a `deny` directly in the person's own entry does this. Everyone else may send, whatever their scopes.

Look for insiders with a `deny` that covers `/event`, such as `/event` itself or `/**`, before you upgrade.

## 3.23.1: roots inside a root

This changes something only on Linux, where one of your `roots` is a folder of another, such as `/srv` and `/srv/docs`, or `/` and anything else.

- **The inner root is no longer listed for people who can open all of the outer one,** administrators among them. They find it there as a folder, and its old addresses still work. It stays listed where they couldn't find it that way: when a folder on the way to it is denied to them, or is a symbolic link.
- **Access is decided by the file.** Whoever may open a file at one address can open it at the others, for reading and, where they could already change it, for changing. Before, only the address that their scopes name worked.
- **An inner root no longer looks empty** to people whose scopes name only that root.
- **A `deny` now also holds for ZIP and tar archives and for `itemCount` at the other address,** as it already did for opening a file.

On every system, shares, `POST /api/util/share-for`, archives and `itemCount` now apply the scopes the same way as opening a file does.

See [Setup & Configuration → Roots inside a root](./setup.md#roots-inside-a-root).
