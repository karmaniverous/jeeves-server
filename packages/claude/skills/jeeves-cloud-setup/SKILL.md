---
name: jeeves-cloud-setup
description: Draft the setup script and settings of the Claude Code cloud environments the user's sessions run on (the Default included) for the connected Jeeves instances, so their plugins load in every session. Use in a cloud session when the user asks to set Jeeves up for cloud sessions or a cloud environment.
---

# Setting Jeeves up for cloud environments

Run this in a cloud session a person started, when the user asks to set Jeeves up for cloud sessions or a cloud environment. Propose everything for the user's approval; change nothing without it.

## What the setup adds

The claude.ai upload of the instance's plugin and of `jeeves-skills` stays needed: only the upload brings the connector (the instance's MCP), unless the user added the connector by hand without the plugin (below). The setup script adds the hooks, the researcher and the skills to the sessions the upload doesn't reach, such as sessions another session starts.

Cover every environment the user's sessions start on. A session started without choosing an environment runs on the user's Default environment; a claude.ai project's environment setting applies to the threads that project starts. So set up the Default environment as well as each project's or repository's environment. A project's main thread is the exception: it runs on a generic environment nobody can set up, so don't propose anything for it. The Default gets the reference script and nothing repository-specific; a repository's own steps stay in that repository's environment. Each environment needs its own settings (step 3): check its network access with the environment tools rather than assuming this session's, since a command that worked here may not reach the network there.

**Without the instance's plugin.** Someone may use an instance through a connector they added by hand, with `jeeves-skills` alone and no `jeeves-<instance>`, so that none of their sessions reach that instance's corpus. Ask whether that is their setup when `claude plugin list` shows no `jeeves-<instance>` for a connected instance. For such an instance, draft the Node block (the PR review hooks in `jeeves-skills` need it too) and, from its marketplace, the `marketplace add` and the `jeeves-skills` install only: never install its `jeeves-<instance>`, and list no transcript settings, no network secret and no `JEEVES_*` variables for it. Its host must still be reachable (step 3, item 1), for the marketplace.

## 1. Learn the instances

Call `server_status` on each connected Jeeves server (tools whose names end in `server_status`). Each `claude` object gives the instance's `publicHost`, its `marketplaceUrl` and its plugin's name (`claude.plugin.name`, `jeeves-<instance>`). A server without a `claude` object serves no plugin: leave it out and say why.

## 2. Draft the script

Start from [the reference script](references/setup.sh). Its first block gives sessions the Node the hooks need: 24.14.0 or later, or the hooks turn themselves off. When the environment's script already links Node 24.14.0 or later into `/opt/node22/bin`, add only what it lacks, inside the block's subshell and log with `N` set to that Node's folder: the `chown -R root:root "$N"` if it unpacks its own Node, and the npm prefix line (`config set prefix /opt/node22`) unless `npm prefix -g` already prints `/opt/node22`. Otherwise run `/opt/node24/bin/node -v`: at 24.14.0 or later, drop the block's download branch (the `if` and its body); with no such Node, keep it and list `nodejs.org` in step 3. The download is linux-x64 only.

Running the block relinks this session's Node, so say so before you run it once here. If the download branch fails, or is skipped because its folder already exists, tell the user it hasn't been seen to work in this session.

With several instances: one `marketplace add` and one install of its `jeeves-<instance>` per instance (except a connector-only instance, above), all inside the plugins' block, and `jeeves-skills` from the first instance only.

The script must keep to the environment's limits:

- at most 100 lines, each at most 200 bytes;
- no step that can fail, since a failing setup script stops sessions from starting: every command's output goes to a log inside a block that cannot fail (the reference's blocks end `|| true` or `|| echo`);
- only commands you have seen work in this session;
- no secrets and no `--config`: cloud hooks read the environment's variables.

It runs only when a container is built fresh.

## 3. List the settings

Give the user this checklist for each environment, the Default included. Every item is needed (except as the next paragraph says): don't drop one or call it optional.

1. **Network access:** Full (recommended), or at least Limited with each instance's host in Allowed domains (and `nodejs.org` when the script keeps the Node download).
2. **Network secret** for each instance's host: header `X-Jeeves-Event-Key`, no prefix (the instance's `/event` reads that header and no other, so not `Authorization: Bearer`). Its value is an MCP key from the instance's dashboard: an unscoped insider's for a team's shared environment, the user's own for their own environment (the Default included).
3. **Setup script:** the one drafted in step 2.
4. **Environment variables:** `JEEVES_SHARE_TRANSCRIPTS=true` and `JEEVES_TRANSCRIPT_PROJECTS=/home/user`, the folder cloud sessions work in, which covers every folder under it. Narrow it (comma-separated folders or globs) only when the user asks.

For an instance used without its plugin (above), only items 1 and 3 apply. On a shared environment, the variables and the secret apply to every member's sessions. Every member's events are sent with that key, but a member whose Claude account email is one of the instance's insiders has their transcripts filed under themselves; anyone else's go under the key's insider. Say both.

## 4. Propose it

Where this session has tools for the cloud environment, read the environment it runs in and propose that environment's script and settings through them. A session can change only its own environment, and can't read another one's script. For each other one (often the Default), look it up (`list_environments`, then `get_environment` with its id) and say which environment each part is for. With no setup script there, print the whole script and the settings for the user to enter. With one, print the blocks to add to it, not a replacement, and ask the user to leave out any block their script already covers (a link of Node 24.14.0 or later into `/opt/node22/bin`, the plugin installs); with an existing link of Node 24.14.0 or later, keep, inside the block's subshell and log with `N` set to that Node's folder, the `chown -R root:root "$N"` if their script unpacks its own Node, and the npm prefix line (`config set prefix /opt/node22`) unless `npm prefix -g` prints `/opt/node22` there; with an older Node, keep the whole block. Wherever this session has no such tools, print the script and the settings for the user to enter.
